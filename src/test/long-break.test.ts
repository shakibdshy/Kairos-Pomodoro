import { describe, expect, it } from "vitest";
import {
  getNextPhase,
  type TimerDurations,
} from "@/features/timer/timer-helpers";

const durations: TimerDurations = { work: 1500, short: 300, long: 900 };
const CADENCE = 4;

describe("long break cadence", () => {
  it("grants a long break when the pomodoro that just finished lands on the cadence", () => {
    expect(getNextPhase("work", 4, durations, CADENCE, true).phase).toBe(
      "long_break",
    );
  });

  it("does not grant a long break for a work phase skipped at the cadence", () => {
    // Regression: the modulo alone handed a second long break to a session the
    // user abandoned right after reaching the cadence.
    expect(getNextPhase("work", 4, durations, CADENCE, false).phase).toBe(
      "short_break",
    );
  });

  it("does not grant a long break before any pomodoro has finished", () => {
    expect(getNextPhase("work", 0, durations, CADENCE, false).phase).toBe(
      "short_break",
    );
  });

  it("still returns to work after a break", () => {
    expect(
      getNextPhase("short_break", 4, durations, CADENCE, false).phase,
    ).toBe("work");
  });
});
