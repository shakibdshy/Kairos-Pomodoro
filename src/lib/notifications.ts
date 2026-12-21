import { useNotificationStore } from "@/features/notifications/use-notification-store";
import { useSettingsStore } from "@/features/settings/use-settings-store";
import { getPlatformCapabilities } from "@/lib/platform";
import { isTauri } from "@/lib/tauri";

type NotificationType = "session-complete" | "break-over" | "focus-complete";

const NOTIFICATION_TITLES: Record<NotificationType, string> = {
  "session-complete": "Focus Session Complete!",
  "break-over": "Break is Over",
  "focus-complete": "Focus time's up!",
};

function getSettings() {
  return useSettingsStore.getState().settings;
}

let audioCtx: AudioContext | null = null;

export async function playChime(): Promise<void> {
  try {
    if (!audioCtx) audioCtx = new AudioContext();
    if (audioCtx.state === "suspended") await audioCtx.resume();
    const ctx = audioCtx;
    const now = ctx.currentTime;

    const frequencies = [523.25, 659.25, 783.99];
    const durations = [0.15, 0.15, 0.3];

    frequencies.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durations[i]);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + durations.slice(0, i).reduce((a, b) => a + b, 0));
      osc.stop(now + durations.slice(0, i + 1).reduce((a, b) => a + b, 0));
    });
  } catch (e) {
    console.error("[Notification] Audio chime failed:", e);
  }
}

export async function sendNotification(
  type: NotificationType,
  body?: string,
): Promise<void> {
  const settings = getSettings();

  if (isTauri()) {
    try {
      const { sendNotification, isPermissionGranted, requestPermission } =
        await import("@tauri-apps/plugin-notification");

      let granted = await isPermissionGranted();
      // Android only ever asks through the explicit Allow pre-prompt or the
      // Settings action. An automatic sender (finish, skip, auto-start) must
      // never surface the system dialog — especially after the user chose
      // "Not now". If permission is missing, the armed deadline alarm or the
      // in-app chime still covers the user; there is just no system alert.
      if (!granted && !getPlatformCapabilities().usesDeadlineTimer) {
        const permission = await requestPermission();
        granted = permission === "granted";

        useNotificationStore.getState().reset();
        useNotificationStore
          .getState()
          .checkPermission()
          .catch(() => {});
      }

      if (granted) {
        await sendNotification({
          title: NOTIFICATION_TITLES[type],
          body: body || "",
        });
      } else {
        console.warn(
          "[Notification] Permission denied, notification not sent.",
        );
      }
    } catch (e) {
      console.error("[Notification] Failed to send:", e);
    }
  }

  if (settings.soundEnabled) {
    await playChime();
  }
}
