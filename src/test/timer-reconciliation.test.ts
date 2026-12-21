import { describe, expect, it } from "vitest";
import {
  adjustTimer,
  pauseTimer,
  reconcileTimer,
  resumeTimer,
  startTimer,
  type TimerPolicyState,
} from "@/features/timer/timer-reconciliation";

const T0 = 1_800_000_000_000;

function androidState(seconds = 600): TimerPolicyState {
  return startTimer({
    phase: "work",
    seconds,
    now: T0,
    usesDeadlineTimer: true,
  });
}

function reconcile(
  state: TimerPolicyState,
  now: number,
  overrides: Partial<{
    usesDeadlineTimer: boolean;
    foreground: boolean;
    autoStartBreaks: boolean;
  }> = {},
) {
  return reconcileTimer(state, now, {
    usesDeadlineTimer: overrides.usesDeadlineTimer ?? true,
    foreground: overrides.foreground ?? true,
    autoStartBreaks: overrides.autoStartBreaks ?? false,
  });
}

describe("timer reconciliation policy", () => {
  it("counts Android background/lock time as focused time while running", () => {
    const state = androidState(600);
    const result = reconcile(state, T0 + 130_000, { foreground: false });
    expect(result.transition).toBe("none");
    expect(result.state.status).toBe("running");
    expect(result.state.secondsRemaining).toBe(470);
  });

  it("completes exactly at the Android deadline without overtime", () => {
    const result = reconcile(androidState(600), T0 + 600_000, {
      foreground: true,
      autoStartBreaks: true,
    });
    expect(result.transition).toBe("completed");
    expect(result.state.status).toBe("focus_complete");
    expect(result.state.secondsRemaining).toBe(0);
    expect(result.state.overtimeSeconds).toBe(0);
    expect(result.autoStartBreak).toBe(true);
  });

  it("completes late with overtime anchored to the deadline", () => {
    const result = reconcile(androidState(600), T0 + 700_000, {
      foreground: false,
      autoStartBreaks: true,
    });
    expect(result.transition).toBe("completed");
    expect(result.state.status).toBe("focus_complete");
    expect(result.state.overtimeSeconds).toBe(100);
    expect(result.state.overtimeAnchorAt).toBe(T0 + 600_000);
    expect(result.autoStartBreak).toBe(false);
  });

  it("continues accruing overtime on the wall clock on Android", () => {
    const completed = reconcile(androidState(600), T0 + 700_000, {
      foreground: false,
    }).state;
    const later = reconcile(completed, T0 + 760_000, { foreground: false });
    expect(later.transition).toBe("overtime");
    expect(later.state.overtimeSeconds).toBe(160);
  });

  it("excludes desktop suspended gaps longer than two minutes from the countdown", () => {
    const state = startTimer({
      phase: "work",
      seconds: 600,
      now: T0,
      usesDeadlineTimer: false,
    });
    const result = reconcile(state, T0 + 130_000, {
      usesDeadlineTimer: false,
      foreground: true,
    });
    expect(result.transition).toBe("none");
    expect(result.state.status).toBe("running");
    expect(result.state.secondsRemaining).toBe(600);
    expect(result.state.deadlineAt).toBe(T0 + 730_000);

    const shortGap = reconcile(state, T0 + 30_000, {
      usesDeadlineTimer: false,
      foreground: true,
    });
    expect(shortGap.state.secondsRemaining).toBe(570);
  });

  it("excludes desktop suspended gaps from overtime", () => {
    const state: TimerPolicyState = {
      ...androidState(600),
      status: "focus_complete",
      secondsRemaining: 0,
      deadlineAt: null,
      overtimeSeconds: 0,
      overtimeAnchorAt: T0 + 600_000,
      lastObservedAt: T0 + 600_000,
    };
    const suspended = reconcile(state, T0 + 900_000, {
      usesDeadlineTimer: false,
      foreground: true,
    });
    expect(suspended.state.overtimeSeconds).toBe(0);
    expect(suspended.state.overtimeAnchorAt).toBe(T0 + 900_000);

    const normal = reconcile(state, T0 + 660_000, {
      usesDeadlineTimer: false,
      foreground: true,
    });
    expect(normal.state.overtimeSeconds).toBe(60);
  });

  it("excludes paused wall time from focused time and resumes from the frozen remaining", () => {
    const running = androidState(600);
    const paused = pauseTimer(running, T0 + 100_000, {
      usesDeadlineTimer: true,
    });
    expect(paused.status).toBe("paused");
    expect(paused.secondsRemaining).toBe(500);
    expect(paused.deadlineAt).toBeNull();

    const stillPaused = reconcile(paused, T0 + 1_000_000, {
      foreground: false,
    });
    expect(stillPaused.state.status).toBe("paused");
    expect(stillPaused.state.secondsRemaining).toBe(500);

    const resumed = resumeTimer(stillPaused.state, T0 + 1_000_000, {
      usesDeadlineTimer: true,
    });
    expect(resumed.status).toBe("running");
    expect(resumed.deadlineAt).toBe(T0 + 1_500_000);

    const afterResume = reconcile(resumed, T0 + 1_100_000, {
      foreground: true,
    });
    expect(afterResume.state.secondsRemaining).toBe(400);
  });

  it("shifts the deadline when time is adjusted while running", () => {
    const running = androidState(600);
    const adjusted = adjustTimer(running, 300, T0 + 100_000, {
      usesDeadlineTimer: true,
    });
    expect(adjusted.totalSeconds).toBe(900);
    expect(adjusted.secondsRemaining).toBe(800);
    expect(adjusted.deadlineAt).toBe(T0 + 900_000);

    const beforeEnd = reconcile(adjusted, T0 + 890_000, {
      foreground: true,
    });
    expect(beforeEnd.state.secondsRemaining).toBe(10);
    expect(beforeEnd.state.status).toBe("running");
  });

  it("shifts the unrounded deadline so the worker and policy cannot drift", () => {
    const adjusted = adjustTimer(androidState(600), 300, T0 + 100_500, {
      usesDeadlineTimer: true,
    });
    // Deadline moves from T0+600000 to T0+900000, not to T0+900500 as a
    // rebuild from ceil-rounded remaining would produce.
    expect(adjusted.deadlineAt).toBe(T0 + 900_000);
    expect(adjusted.secondsRemaining).toBe(800);
  });

  it("treats a negative adjustment that crosses the deadline as completion", () => {
    const adjusted = adjustTimer(androidState(600), -600, T0 + 10_000, {
      usesDeadlineTimer: true,
    });
    expect(adjusted.status).toBe("focus_complete");
    expect(adjusted.secondsRemaining).toBe(0);
    expect(adjusted.deadlineAt).toBeNull();
    expect(adjusted.overtimeSeconds).toBe(0);
    expect(adjusted.overtimeAnchorAt).toBe(T0 + 10_000);
    expect(adjusted.totalSeconds).toBe(10);
  });

  it("carries an adjustment while paused without consulting a deadline", () => {
    const paused = pauseTimer(androidState(600), T0 + 100_000, {
      usesDeadlineTimer: true,
    });
    const adjusted = adjustTimer(paused, 300, T0 + 500_000, {
      usesDeadlineTimer: true,
    });
    expect(adjusted.status).toBe("paused");
    expect(adjusted.deadlineAt).toBeNull();
    expect(adjusted.totalSeconds).toBe(900);
    expect(adjusted.secondsRemaining).toBe(800);
  });

  it("clamps negative adjustments and never invents focused time", () => {
    const paused = pauseTimer(androidState(300), T0, {
      usesDeadlineTimer: true,
    });
    const adjusted = adjustTimer(paused, -300, T0, {
      usesDeadlineTimer: true,
    });
    expect(adjusted.totalSeconds).toBe(0);
    expect(adjusted.secondsRemaining).toBe(0);
  });

  it("auto-starts breaks only when enabled, work phase, and observed in the foreground on Android", () => {
    const android = androidState(600);
    const foreground = reconcile(android, T0 + 600_000, {
      foreground: true,
      autoStartBreaks: true,
    });
    expect(foreground.autoStartBreak).toBe(true);

    const background = reconcile(android, T0 + 600_000, {
      foreground: false,
      autoStartBreaks: true,
    });
    expect(background.autoStartBreak).toBe(false);

    const disabled = reconcile(android, T0 + 600_000, {
      foreground: true,
      autoStartBreaks: false,
    });
    expect(disabled.autoStartBreak).toBe(false);

    const breakPhase = startTimer({
      phase: "short_break",
      seconds: 300,
      now: T0,
      usesDeadlineTimer: true,
    });
    expect(
      reconcile(breakPhase, T0 + 300_000, {
        foreground: true,
        autoStartBreaks: true,
      }).autoStartBreak,
    ).toBe(false);

    const desktop = startTimer({
      phase: "work",
      seconds: 600,
      now: T0,
      usesDeadlineTimer: false,
    });
    expect(
      reconcile(desktop, T0 + 600_000, {
        usesDeadlineTimer: false,
        foreground: false,
        autoStartBreaks: true,
      }).autoStartBreak,
    ).toBe(true);
  });
});
