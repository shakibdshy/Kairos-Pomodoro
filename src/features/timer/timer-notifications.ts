import type { TimerPhase } from "@/features/timer/timer-types";
import { playChime, sendNotification } from "@/lib/notifications";

export interface PhaseCompleteOptions {
  /**
   * Android arms an exact alarm per phase deadline as the one system
   * notification (it fires even when the app is backgrounded or killed), so
   * the in-app completion must not send a second one — pass false to keep
   * just the chime. Desktop has no scheduled alarm and keeps the immediate
   * notification.
   */
  systemNotification?: boolean;
}

export function notifyPhaseComplete(
  phase: TimerPhase,
  durationMin: number,
  options: PhaseCompleteOptions = {},
) {
  playChime();

  if (options.systemNotification === false) return;

  const phaseLabel = phase === "work" ? "focus" : phase.replace("_", " ");
  const isWorkPhase = phase === "work";

  sendNotification(
    isWorkPhase ? "focus-complete" : "break-over",
    `Your ${durationMin}m ${phaseLabel} is complete. You're now in overtime.`,
  );
}

export function notifySessionComplete() {
  sendNotification(
    "session-complete",
    "Great work! Your focus session has been recorded.",
  );
}

export function notifySkipped(phase: TimerPhase) {
  sendNotification(
    phase === "work" ? ("session-complete" as const) : ("break-over" as const),
    `Your ${phase.replace("_", " ")} has ended.`,
  );
}
