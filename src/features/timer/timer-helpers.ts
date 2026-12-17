import type { TimerPhase } from "@/features/timer/timer-types";
import { POMOS_BEFORE_LONG_BREAK } from "@/lib/constants";

interface TimerDurations {
  work: number;
  short: number;
  long: number;
}

export function getPhaseDuration(
  phase: TimerPhase,
  durations: TimerDurations,
): number {
  return durations[
    phase === "work" ? "work" : phase === "short_break" ? "short" : "long"
  ];
}

export function getPhaseDurationKey(phase: TimerPhase): keyof TimerDurations {
  return phase === "work" ? "work" : phase === "short_break" ? "short" : "long";
}

/** Focused time: planned duration minus what remains, plus overtime. The
 *  countdown freezes during pause, so paused time is excluded by construction.
 *  The one definition of session duration — every exit path and the finish
 *  summary must derive their numbers through this. */
export function focusedSeconds(timer: {
  totalSeconds: number;
  secondsRemaining: number;
  overtimeSeconds: number;
}): number {
  return Math.max(
    0,
    timer.totalSeconds - timer.secondsRemaining + timer.overtimeSeconds,
  );
}

export function determineBreakPhase(
  durationSec: number,
  durations: TimerDurations,
): TimerPhase {
  const longDelta = Math.abs(durationSec - durations.long);
  const shortDelta = Math.abs(durationSec - durations.short);
  return longDelta <= shortDelta ? "long_break" : "short_break";
}

/**
 * Cadence for the long break. Guarded because the value is read from persisted
 * settings, which may be absent or corrupt — a non-positive cadence would make
 * the modulo below NaN and silently disable long breaks entirely.
 */
export function resolveLongBreakCadence(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1
    ? Math.floor(value)
    : POMOS_BEFORE_LONG_BREAK;
}

export function getNextPhase(
  currentPhase: TimerPhase,
  pomosCompleted: number,
  durations: TimerDurations,
  /** Cadence for the long break; falls back to the default when unset. */
  pomosBeforeLongBreak: number = POMOS_BEFORE_LONG_BREAK,
  /**
   * Whether a pomodoro was completed in the transition being resolved. A long
   * break needs this as well as the cadence: the modulo alone grants one to a
   * work phase abandoned at exactly the cadence, because the counter has not
   * moved.
   */
  pomodoroJustCompleted: boolean = true,
): { phase: TimerPhase; duration: number } {
  if (currentPhase === "work") {
    const cadence = resolveLongBreakCadence(pomosBeforeLongBreak);
    // Zero completions means no focus session has finished — skipping an
    // unfinished first session must not jump straight to a long break.
    if (
      pomodoroJustCompleted &&
      pomosCompleted > 0 &&
      pomosCompleted % cadence === 0
    ) {
      return { phase: "long_break", duration: durations.long };
    }
    return { phase: "short_break", duration: durations.short };
  }
  return { phase: "work", duration: durations.work };
}

export type { TimerDurations };
