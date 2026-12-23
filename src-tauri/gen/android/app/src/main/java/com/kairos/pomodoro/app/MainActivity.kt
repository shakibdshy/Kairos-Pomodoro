package com.kairos.pomodoro.app

import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.util.Locale
import org.json.JSONObject

class MainActivity : TauriActivity() {
  private var activeWebView: WebView? = null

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
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    activeWebView = webView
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
