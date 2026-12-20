import { create } from "zustand";
import { getSetting, setSetting } from "@/lib/db";
import { getPlatformCapabilities } from "@/lib/platform";
import { isTauri } from "@/lib/tauri";

export type NotificationStatus =
  "unknown" | "granted" | "denied" | "unavailable";

/**
 * The in-app pre-prompt decision (Android). The system permission dialog is
 * only ever triggered after the user picks Allow; "Not now" dismisses without
 * requesting, and the choice persists so the prompt is a first-start event,
 * not a recurring nag. Settings → Notifications is the recovery path.
 */
export type NotificationPromptChoice = "allowed" | "not_now";

const PROMPT_KEY = "notification_prompt";

interface NotificationStore {
  status: NotificationStatus;
  checking: boolean;
  error: string | null;
  /** The recorded pre-prompt decision; null until the user has chosen. */
  promptChoice: NotificationPromptChoice | null;
  loadPromptChoice: () => Promise<void>;
  recordPromptChoice: (choice: NotificationPromptChoice) => Promise<void>;
  checkPermission: () => Promise<void>;
  requestPermission: () => Promise<NotificationStatus>;
  reset: () => void;
}

export const useNotificationStore = create<NotificationStore>((set) => ({
  status: "unknown",
  checking: false,
  error: null,
  promptChoice: null,

  loadPromptChoice: async () => {
    try {
      const raw = await getSetting(PROMPT_KEY);
      set({
        promptChoice: raw === "allowed" || raw === "not_now" ? raw : null,
      });
    } catch (err) {
      console.error("[Notification] Failed to load prompt choice:", err);
    }
  },

  recordPromptChoice: async (choice) => {
    set({ promptChoice: choice });
    try {
      await setSetting(PROMPT_KEY, choice);
    } catch (err) {
      console.error("[Notification] Failed to persist prompt choice:", err);
    }
  },

  checkPermission: async () => {
    set({ checking: true, error: null });
    try {
      if (!isTauri()) {
        set({ status: "unavailable", checking: false });
        return;
      }

      const { isPermissionGranted } = await import(
        "@tauri-apps/plugin-notification"
      );
      const granted = await isPermissionGranted();
      const newStatus: NotificationStatus = granted ? "granted" : "denied";
      set({
        status: newStatus,
        checking: false,
      });
    } catch (e) {
      console.error("[Notification] Permission check failed:", e);
      set({
        status: "denied",
        checking: false,
        error: String(e),
      });
    }
  },

  requestPermission: async () => {
    set({ checking: true, error: null });
    try {
      if (!isTauri()) {
        set({
          status: "unavailable",
          checking: false,
          error: null,
        });
        return "unavailable";
      }

      const { isPermissionGranted, requestPermission, sendNotification } =
        await import("@tauri-apps/plugin-notification");

      let granted = await isPermissionGranted();

      if (!granted) {
        if (getPlatformCapabilities().usesDeadlineTimer) {
          // Android 13+: the POST_NOTIFICATIONS runtime request is the only
          // honest path. Sending a notification to "trigger" the dialog (the
          // desktop workaround below) does not work here and would count as
          // an install-time prompt.
          const result = await requestPermission();
          granted = result === "granted";
        } else {
          console.log(
            "[Notification] Permission not granted, attempting to send to trigger OS dialog...",
          );

          try {
            await sendNotification({
              title: "Kairos-Pomodoro",
              body: "Notifications enabled! You'll receive alerts when your timer ends.",
            });

            granted = true;
            console.log("[Notification] Test notification sent successfully!");
          } catch (sendErr) {
            console.error("[Notification] Send failed:", sendErr);

            try {
              const result = await requestPermission();
              granted = result === "granted";
              console.log("[Notification] requestPermission result:", result);
            } catch {
              granted = false;
            }
          }
        }
      }

      const newStatus: NotificationStatus = granted ? "granted" : "denied";
      set({ status: newStatus, checking: false });
      return newStatus;
    } catch (e) {
      console.error("[Notification] Request failed:", e);
      set({
        status: "denied",
        checking: false,
        error: String(e),
      });
      return "denied";
    }
  },

  reset: () => set({ status: "unknown", checking: false, error: null }),
}));
