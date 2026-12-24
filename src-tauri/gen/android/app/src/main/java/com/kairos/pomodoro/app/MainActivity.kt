package com.kairos.pomodoro.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.util.Locale
import org.json.JSONObject

class MainActivity : TauriActivity() {
  private companion object {
    const val TIMER_CHANNEL_ID = "kairos-timer-live"
    const val TIMER_NOTIFICATION_ID = 2222
    const val ACTION_TIMER_PAUSE = "com.kairos.pomodoro.app.action.TIMER_PAUSE"
    const val ACTION_TIMER_RESUME = "com.kairos.pomodoro.app.action.TIMER_RESUME"
  }

  private var activeWebView: WebView? = null
  private var timerNotificationReady = false
  private var pendingNotificationAction: String? = null

  // The web layer reports the resolved in-app theme (light/dark/system) so the
  // system bar icons follow what is actually on screen rather than the OS
  // night-mode setting, which can differ from the app's persisted theme.
  private var appDarkTheme: Boolean? = null

  // Cached as a JSON string because the JS bridge reads it on the JavaBridge
  // thread while WindowInsets callbacks update it on the UI thread.
  @Volatile
  private var systemBarInsetsJson: String =
    """{"top":0,"right":0,"bottom":0,"left":0}"""

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    applySystemBarAppearance(isSystemDark(resources.configuration))
    handleNotificationIntent(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    handleNotificationIntent(intent)
  }

  private fun handleNotificationIntent(intent: Intent?) {
    when (intent?.action) {
      ACTION_TIMER_PAUSE -> deliverNotificationAction("pause")
      ACTION_TIMER_RESUME -> deliverNotificationAction("resume")
    }
  }

  private fun deliverNotificationAction(action: String) {
    val webView = activeWebView
    if (webView == null || !timerNotificationReady) {
      pendingNotificationAction = action
      return
    }
    webView.post {
      webView.evaluateJavascript(
        "window.__kairosNotificationAction && window.__kairosNotificationAction({action:\"$action\"});",
        null,
      )
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    activeWebView = webView
    timerNotificationReady = false
    webView.addJavascriptInterface(KairosNativeBridge(), "KairosNative")

    // WebView 133 only forwards display-cutout insets to env(safe-area-inset-*)
    // on Android, so the navigation/gesture bar inset is pushed to CSS as a
    // custom property. Modern WebViews (M144+) also expose systemBars() through
    // env(), and the web side takes max() of both.
    //
    // Listen on the parent content view, not the WebView itself: Chromium
    // installs its own insets listener on the WebView to resolve env() (and to
    // react to the IME), and replacing it would break that. Returning the
    // insets untouched lets the ViewGroup continue dispatching to its children.
    webView.addOnAttachStateChangeListener(
      object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(view: View) {
          val parent = view.parent as? View ?: return
          view.removeOnAttachStateChangeListener(this)
          ViewCompat.setOnApplyWindowInsetsListener(parent) { _, windowInsets ->
            publishSystemBarInsets(windowInsets)
            windowInsets
          }
          ViewCompat.requestApplyInsets(parent)
        }

        override fun onViewDetachedFromWindow(view: View) = Unit
      }
    )
  }

  private fun publishSystemBarInsets(windowInsets: WindowInsetsCompat) {
    val bars = windowInsets.getInsets(
      WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
    )
    val density = resources.displayMetrics.density.toDouble()
    val json = JSONObject()
      .put("top", bars.top / density)
      .put("right", bars.right / density)
      .put("bottom", bars.bottom / density)
      .put("left", bars.left / density)
      .toString()
    systemBarInsetsJson = json
    activeWebView?.post {
      activeWebView?.evaluateJavascript(
        "window.__kairosNativeInsets && window.__kairosNativeInsets($json);",
        null,
      )
    }
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    // Until the web layer reports the app theme, follow the OS setting so the
    // first frame after rotation/theme change still has readable system icons.
    if (appDarkTheme == null) {
      applySystemBarAppearance(isSystemDark(newConfig))
    }
  }

  override fun onDestroy() {
    activeWebView = null
    super.onDestroy()
  }

  private inner class KairosNativeBridge {
    @JavascriptInterface
    fun setTheme(isDark: Boolean) {
      runOnUiThread {
        appDarkTheme = isDark
        applySystemBarAppearance(isDark)
      }
    }

    @JavascriptInterface
    fun getInsets(): String = systemBarInsetsJson

    @JavascriptInterface
    fun showTimerNotification(payload: String) {
      runOnUiThread { updateTimerNotification(payload) }
    }

    @JavascriptInterface
    fun hideTimerNotification() {
      runOnUiThread { cancelTimerNotification() }
    }

    @JavascriptInterface
    fun timerNotificationReady() {
      runOnUiThread {
        timerNotificationReady = true
        pendingNotificationAction?.let { action ->
          pendingNotificationAction = null
          deliverNotificationAction(action)
        }
      }
    }

    @JavascriptInterface
    fun getDynamicColors(): String {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
        return """{"available":false}"""
      }
      return try {
        val palette = linkedMapOf(
          "accent100" to "system_accent1_100",
          "accent200" to "system_accent1_200",
          "accent300" to "system_accent1_300",
          "accent700" to "system_accent1_700",
          "neutral50" to "system_neutral1_50",
          "neutral100" to "system_neutral1_100",
          "neutral200" to "system_neutral1_200",
          "neutral300" to "system_neutral1_300",
          "neutral700" to "system_neutral1_700",
          "neutral800" to "system_neutral1_800",
          "neutral900" to "system_neutral1_900",
        )
        val json = JSONObject().put("available", true)
        for ((key, resourceName) in palette) {
          val id = resources.getIdentifier(resourceName, "color", "android")
          if (id == 0) {
            return """{"available":false}"""
          }
          json.put(key, toHex(resources.getColor(id, null)))
        }
        json.toString()
      } catch (_: Exception) {
        """{"available":false}"""
      }
    }
  }

  private fun updateTimerNotification(payloadJson: String) {
    val payload = try {
      JSONObject(payloadJson)
    } catch (_: Exception) {
      cancelTimerNotification()
      return
    }
    val status = payload.optString("status")
    if (status != "running" && status != "paused" && status != "focus_complete") {
      cancelTimerNotification()
      return
    }
    if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) {
      cancelTimerNotification()
      return
    }
    ensureTimerChannel()

    val phaseLabel = payload.optString("phaseLabel").ifBlank { "Focus" }
    val title = payload.optString("title").ifBlank { phaseLabel }
    val accent = parseColor(payload.optString("accentColor")) ?: Color.parseColor("#C2652A")

    val builder = NotificationCompat.Builder(this, TIMER_CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_stat_kairos_timer)
      .setContentTitle(title)
      .setContentIntent(openAppIntent())
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setShowWhen(false)
      .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setColor(accent)

    when (status) {
      "running" -> {
        val deadlineAt = payload.optLong("deadlineAt", 0L)
        builder.setSubText(phaseLabel)
        if (deadlineAt > System.currentTimeMillis()) {
          builder
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setWhen(deadlineAt)
            .setShowWhen(true)
            .setContentText("$phaseLabel remaining")
        } else {
          val remaining = payload.optInt("remainingSeconds", 0)
          builder.setContentText("$phaseLabel remaining · ${formatTimer(remaining)}")
        }
        builder.addAction(
          NotificationCompat.Action.Builder(
            android.R.drawable.ic_media_pause,
            "Pause",
            timerActionIntent(ACTION_TIMER_PAUSE, 1),
          ).build(),
        )
      }
      "paused" -> {
        val remaining = payload.optInt("remainingSeconds", 0)
        builder
          .setSubText("$phaseLabel · Paused")
          .setContentText(formatTimer(remaining))
          .addAction(
            NotificationCompat.Action.Builder(
              android.R.drawable.ic_media_play,
              "Resume",
              timerActionIntent(ACTION_TIMER_RESUME, 2),
            ).build(),
          )
      }
      "focus_complete" -> {
        val anchor = payload.optLong("overtimeAnchorAt", 0L)
        builder
          .setSubText("$phaseLabel · Overtime")
          .setContentText("Overtime")
          .setUsesChronometer(true)
          .setChronometerCountDown(false)
          .setWhen(if (anchor > 0) anchor else System.currentTimeMillis())
          .setShowWhen(true)
          .addAction(
            NotificationCompat.Action.Builder(
              android.R.drawable.ic_media_pause,
              "Pause",
              timerActionIntent(ACTION_TIMER_PAUSE, 1),
            ).build(),
          )
      }
    }

    try {
      NotificationManagerCompat.from(this)
        .notify(TIMER_NOTIFICATION_ID, builder.build())
    } catch (_: SecurityException) {
      cancelTimerNotification()
    }
  }

  private fun cancelTimerNotification() {
    try {
      NotificationManagerCompat.from(this).cancel(TIMER_NOTIFICATION_ID)
    } catch (_: Exception) {
      // Notification permission can be revoked at any time.
    }
  }

  private fun ensureTimerChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(TIMER_CHANNEL_ID) == null) {
      val channel = NotificationChannel(
        TIMER_CHANNEL_ID,
        "Running timer",
        NotificationManager.IMPORTANCE_LOW,
      ).apply {
        description = "Live countdown while a focus or break timer is running"
        setShowBadge(false)
        enableVibration(false)
        setSound(null, null)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      }
      manager.createNotificationChannel(channel)
    }
  }

  private fun openAppIntent(): PendingIntent {
    val intent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    return PendingIntent.getActivity(
      this,
      10,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun timerActionIntent(action: String, requestCode: Int): PendingIntent {
    val intent = Intent(this, MainActivity::class.java).apply {
      this.action = action
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    return PendingIntent.getActivity(
      this,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun parseColor(value: String): Int? =
    if (value.isBlank()) null else try {
      Color.parseColor(value)
    } catch (_: IllegalArgumentException) {
      null
    }

  private fun formatTimer(seconds: Int): String {
    val safe = maxOf(0, seconds)
    val minutes = safe / 60
    val secs = safe % 60
    return if (minutes >= 60) {
      String.format(Locale.US, "%d:%02d:%02d", minutes / 60, minutes % 60, secs)
    } else {
      String.format(Locale.US, "%02d:%02d", minutes, secs)
    }
  }

  private fun toHex(color: Int): String =
    String.format(Locale.US, "#%06X", 0xFFFFFF and color)

  private fun applySystemBarAppearance(isDark: Boolean) {
    val controller = WindowCompat.getInsetsController(window, window.decorView)
    controller.isAppearanceLightStatusBars = !isDark
    controller.isAppearanceLightNavigationBars = !isDark
  }

  private fun isSystemDark(configuration: Configuration): Boolean =
    (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
      Configuration.UI_MODE_NIGHT_YES
}
