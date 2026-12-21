import type { TimerPhase } from "@/features/timer/timer-types";
import { getPlatformCapabilities } from "@/lib/platform";

/**
 * Schedules the Android system notification that fires at the current phase
 * deadline, so a focus session or break that ends while the app is
 * backgrounded, the screen is locked, or the process was killed still alerts
 * the user. Production arms a native exact alarm through the notification
 * plugin; every other platform is a no-op because their timer runs in the
 * foreground and notifies directly on completion.
 */
export interface DeadlineScheduler {
  schedulePhaseEnd(
    deadlineAt: number,
    phase: TimerPhase,
    durationMinutes: number,
  ): Promise<void>;
  cancelPhaseEnd(): Promise<void>;
}

/**
 * Fixed id of the single live phase-end notification. Kairos has at most one
 * live phase, so one id lets Pause/Resume/adjustments/Skip/Finish replace or
 * drop the pending alarm (the plugin persists pending notifications by id).
 */
const PHASE_END_NOTIFICATION_ID = 1001;
const PHASE_END_CHANNEL_ID = "phase-deadline";

/**
 * The alarm is armed slightly after the deadline: in the foreground the
 * worker observes completion within this grace window and cancels the
 * notification, so the in-app chime never collides with the scheduled alert.
 * While backgrounded the extra second and a half is invisible.
 */
const SCHEDULE_GRACE_MS = 1500;

const PHASE_LABELS: Record<TimerPhase, string> = {
  work: "focus",
  short_break: "short break",
  long_break: "long break",
};

const noopScheduler: DeadlineScheduler = {
  schedulePhaseEnd: async () => {},
  cancelPhaseEnd: async () => {},
};

let override: DeadlineScheduler | null = null;

/**
 * Test seam: inject a fake scheduler (timer tests assert every lifecycle
 * transition). Pass null to restore platform detection. Production code
 * never calls this.
 */
export function setDeadlineScheduler(
  scheduler: DeadlineScheduler | null,
): void {
  override = scheduler;
}

function activeScheduler(): DeadlineScheduler {
  if (override) return override;
  if (!getPlatformCapabilities().usesDeadlineTimer) return noopScheduler;
  return androidScheduler;
}

function phaseEndBody(
  deadlineAt: number,
  phase: TimerPhase,
  durationMinutes: number,
): string {
  return `Your ${durationMinutes}m ${PHASE_LABELS[phase]} phase ended at ${formatEndTime(new Date(deadlineAt))}.`;
}

function formatEndTime(date: Date): string {
  let hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, "0");
  const suffix = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${hours}:${minutes}${suffix}`;
}

/**
 * Generation counter for native schedule/cancel calls. Native calls are async
 * (permission check, channel creation, then send), so a Pause/Skip/Reset can
 * finish cancelling before an earlier schedule resumes. The latest transition
 * wins: only the newest generation may arm or cancel.
 */
let scheduleGeneration = 0;

const androidScheduler: DeadlineScheduler = {
  async schedulePhaseEnd(deadlineAt, phase, durationMinutes) {
    const generation = ++scheduleGeneration;
    try {
      const plugin = await import("@tauri-apps/plugin-notification");

      // Never prompt here — a user who declined notifications keeps a fully
      // working timer; #65 owns the permission UX.
      if (!(await plugin.isPermissionGranted())) return;

      // A missing channel silences the notification entirely, so make sure
      // the deadline channel exists before arming the alarm (best effort).
      await plugin.createChannel({
        id: PHASE_END_CHANNEL_ID,
        name: "Phase deadlines",
        description:
          "Alerts when a focus session or break reaches its deadline",
        importance: 4, // Importance.High
        vibration: true,
      });

      if (generation !== scheduleGeneration) return;

      const fireAt = deadlineAt + SCHEDULE_GRACE_MS;
      if (fireAt <= Date.now()) return;

      await plugin.sendNotification({
        id: PHASE_END_NOTIFICATION_ID,
        channelId: PHASE_END_CHANNEL_ID,
        title: "Kairos-Pomodoro",
        body: phaseEndBody(deadlineAt, phase, durationMinutes),
        // Exact alarm (USE_EXACT_ALARM); the plugin falls back to
        // allow-while-idle when exact scheduling is unavailable, and the
        // timer still reconciles on resume either way.
        schedule: plugin.Schedule.at(new Date(fireAt), false, true),
      });
    } catch (error) {
      // Scheduling must never break the timer: reconciliation on resume is
      // the correctness guarantee, this notification is only the alert.
      console.warn("[Timer] Failed to schedule phase-end notification:", error);
    }
  },

  async cancelPhaseEnd() {
    scheduleGeneration++;
    try {
      const plugin = await import("@tauri-apps/plugin-notification");
      // Drop the pending alarm and any already-fired tray notification, so a
      // Skip/Reset after the deadline never leaves a stale phase-end alert.
      await plugin.cancel([PHASE_END_NOTIFICATION_ID]);
      await plugin.removeActive([{ id: PHASE_END_NOTIFICATION_ID }]);
    } catch (error) {
      console.warn("[Timer] Failed to cancel phase-end notification:", error);
    }
  },
};

export function schedulePhaseEnd(
  deadlineAt: number,
  phase: TimerPhase,
  durationMinutes: number,
): Promise<void> {
  return activeScheduler().schedulePhaseEnd(deadlineAt, phase, durationMinutes);
}

export function cancelPhaseEnd(): Promise<void> {
  return activeScheduler().cancelPhaseEnd();
}
