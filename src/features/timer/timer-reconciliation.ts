import type { TimerPhase, TimerStatus } from "@/features/timer/timer-types";

/**
 * Pure reconciliation policy for the timer's wall-clock state.
 *
 * Desktop excludes "suspended" gaps longer than two minutes from the
 * countdown/overtime (the machine slept, the timer was not running). Android
 * treats background, lock and Doze time as focused time: a running session is
 * anchored to an absolute deadline and only Pause excludes time. The policy
 * takes the clock as an argument so both modes are testable.
 */

export const SUSPENDED_GAP_MS = 120_000;

export interface TimerPolicyState {
  phase: TimerPhase;
  status: TimerStatus;
  secondsRemaining: number;
  totalSeconds: number;
  deadlineAt: number | null;
  overtimeSeconds: number;
  overtimeAnchorAt: number | null;
  lastObservedAt: number;
}

export interface StartTimerInput {
  phase: TimerPhase;
  seconds: number;
  now: number;
  usesDeadlineTimer: boolean;
}

export interface TimerPolicyOptions {
  usesDeadlineTimer: boolean;
}

export interface ReconcileOptions extends TimerPolicyOptions {
  foreground: boolean;
  autoStartBreaks: boolean;
}

export type TimerTransition = "none" | "completed" | "overtime";

export interface ReconcileResult {
  state: TimerPolicyState;
  transition: TimerTransition;
  autoStartBreak: boolean;
}

export function startTimer({
  phase,
  seconds,
  now,
}: StartTimerInput): TimerPolicyState {
  return {
    phase,
    status: "running",
    secondsRemaining: seconds,
    totalSeconds: seconds,
    deadlineAt: now + seconds * 1000,
    overtimeSeconds: 0,
    overtimeAnchorAt: null,
    lastObservedAt: now,
  };
}

function remainingFromDeadline(deadlineAt: number, now: number): number {
  return Math.max(0, Math.ceil((deadlineAt - now) / 1000));
}

export function reconcileTimer(
  state: TimerPolicyState,
  now: number,
  options: ReconcileOptions,
): ReconcileResult {
  const { usesDeadlineTimer, foreground, autoStartBreaks } = options;

  if (state.status === "idle" || state.status === "paused") {
    return {
      state: { ...state, lastObservedAt: now },
      transition: "none",
      autoStartBreak: false,
    };
  }

  if (state.status === "running") {
    let deadlineAt = state.deadlineAt ?? now + state.secondsRemaining * 1000;

    if (!usesDeadlineTimer && state.deadlineAt !== null) {
      const gap = Math.max(0, now - state.lastObservedAt);
      if (gap > SUSPENDED_GAP_MS) {
        deadlineAt += gap;
      }
    }

    const remaining = remainingFromDeadline(deadlineAt, now);
    if (remaining > 0) {
      return {
        state: {
          ...state,
          status: "running",
          secondsRemaining: remaining,
          deadlineAt,
          lastObservedAt: now,
        },
        transition: "none",
        // Auto-start is a desktop capability that does not depend on
        // foreground/background observation; on Android it is gated on the
        // completion being observed in the foreground.
        autoStartBreak:
          !usesDeadlineTimer && state.phase === "work" && autoStartBreaks,
      };
    }

    const overtimeAnchorAt = deadlineAt;
    const overtimeSeconds = Math.max(
      0,
      Math.floor((now - overtimeAnchorAt) / 1000),
    );
    const autoStartBreak =
      state.phase === "work" &&
      autoStartBreaks &&
      (!usesDeadlineTimer || foreground);

    return {
      state: {
        ...state,
        status: "focus_complete",
        secondsRemaining: 0,
        deadlineAt: null,
        overtimeSeconds,
        overtimeAnchorAt,
        lastObservedAt: now,
      },
      transition: "completed",
      autoStartBreak,
    };
  }

  // focus_complete: overtime accrues on the wall clock. Desktop excludes a
  // suspended gap; Android keeps counting through background/lock/Doze.
  let anchor = state.overtimeAnchorAt ?? now;
  if (!usesDeadlineTimer) {
    const gap = Math.max(0, now - state.lastObservedAt);
    if (gap > SUSPENDED_GAP_MS) {
      anchor += gap;
    }
  }
  const overtimeSeconds = Math.max(0, Math.floor((now - anchor) / 1000));

  return {
    state: {
      ...state,
      status: "focus_complete",
      secondsRemaining: 0,
      deadlineAt: null,
      overtimeSeconds,
      overtimeAnchorAt: anchor,
      lastObservedAt: now,
    },
    transition: "overtime",
    autoStartBreak: false,
  };
}

export function pauseTimer(
  state: TimerPolicyState,
  now: number,
  options: TimerPolicyOptions,
): TimerPolicyState {
  if (state.status !== "running") return state;

  const advanced = reconcileTimer(state, now, {
    ...options,
    foreground: true,
    autoStartBreaks: false,
  }).state;
  if (advanced.status !== "running") return advanced;

  return {
    ...advanced,
    status: "paused",
    deadlineAt: null,
    lastObservedAt: now,
  };
}

export function resumeTimer(
  state: TimerPolicyState,
  now: number,
  _options: TimerPolicyOptions,
): TimerPolicyState {
  if (state.status !== "paused" && state.status !== "running") return state;

  return {
    ...state,
    status: "running",
    deadlineAt: now + state.secondsRemaining * 1000,
    lastObservedAt: now,
  };
}

export function adjustTimer(
  state: TimerPolicyState,
  deltaSeconds: number,
  now: number,
  options: TimerPolicyOptions,
): TimerPolicyState {
  let base = state;
  if (state.status === "running") {
    base = reconcileTimer(state, now, {
      ...options,
      foreground: true,
      autoStartBreaks: false,
    }).state;
    if (base.status !== "running") return base;
  }

  const focused = base.totalSeconds - base.secondsRemaining;
  const secondsRemaining = Math.max(0, base.secondsRemaining + deltaSeconds);
  const totalSeconds = focused + secondsRemaining;
  const deadlineAt =
    base.status === "running"
      ? secondsRemaining > 0
        ? now + secondsRemaining * 1000
        : now
      : null;

  return {
    ...base,
    secondsRemaining,
    totalSeconds,
    deadlineAt,
    lastObservedAt: now,
  };
}
