import { describe, expect, it, vi } from "vitest";
import { timerWorkerCode } from "@/features/timer/use-timer-worker";

/**
 * The countdown runs inside a Web Worker built from timerWorkerCode, which is
 * invisible to the store-level tests (they mock the worker away). These tests
 * evaluate the actual script against a sandboxed `self` so the pause/adjust
 * behavior is pinned directly.
 */
function createWorkerSandbox() {
  const posted: Array<Record<string, unknown>> = [];
  let tick: (() => void) | null = null;
  let nowMs = 1_000_000;

  const setIntervalMock = vi.fn((cb: () => void) => {
    tick = cb;
    return 1;
  });
  const clearIntervalMock = vi.fn(() => {
    tick = null;
  });

  const self: {
    onmessage: ((e: { data: Record<string, unknown> }) => void) | null;
    postMessage: (m: Record<string, unknown>) => void;
  } = { onmessage: null, postMessage: (m) => posted.push(m) };

  new Function("self", "setInterval", "clearInterval", "Date", timerWorkerCode)(
    self,
    setIntervalMock,
    clearIntervalMock,
    { now: () => nowMs },
  );

  return {
    posted,
    setIntervalMock,
    clearIntervalMock,
    get tick() {
      return tick;
    },
    get nowMs() {
      return nowMs;
    },
    advanceSeconds(s: number) {
      nowMs += s * 1000;
      if (tick) tick();
    },
    send(data: Record<string, unknown>) {
      if (!self.onmessage) {
        throw new Error("worker script did not install an onmessage handler");
      }
      self.onmessage({ data });
    },
  };
}

describe("timer worker script", () => {
  it("carries an adjustment while paused without restarting the countdown", () => {
    const worker = createWorkerSandbox();
    worker.send({ command: "start", seconds: 10 });
    worker.advanceSeconds(2);
    worker.send({ command: "pause" });

    worker.send({ command: "add_time", seconds: 300 });

    // Paused stays paused: no new interval, and no further ticks advance time.
    expect(worker.setIntervalMock).toHaveBeenCalledTimes(1);
    const ticksBefore = worker.posted.filter((m) => m.type === "tick").length;
    worker.advanceSeconds(5);
    const ticksAfter = worker.posted.filter((m) => m.type === "tick").length;
    expect(ticksAfter).toBe(ticksBefore);
  });

  it("resumes from the adjusted remaining instead of the stale value", () => {
    const worker = createWorkerSandbox();
    worker.send({ command: "start", seconds: 10 });
    worker.advanceSeconds(2); // remaining 8
    worker.send({ command: "pause" });

    worker.send({ command: "add_time", seconds: 300 }); // remaining 308
    worker.send({ command: "resume" });
    expect(worker.setIntervalMock).toHaveBeenCalledTimes(2);

    worker.advanceSeconds(2); // 308 - 2
    const lastTick = worker.posted.filter((m) => m.type === "tick").at(-1);
    expect(lastTick).toEqual({ type: "tick", remaining: 306 });
  });

  it("does not consult the wall-clock deadline while paused", () => {
    // Regression: add_time while paused used to recompute remaining from the
    // stale deadline, which sat in the past during a long pause and zeroed it.
    const worker = createWorkerSandbox();
    worker.send({ command: "start", seconds: 10 });
    worker.advanceSeconds(2);
    worker.send({ command: "pause" });

    worker.advanceSeconds(7200); // 2 hours paused
    worker.send({ command: "add_time", seconds: 300 });
    worker.send({ command: "resume" });
    worker.advanceSeconds(1);

    const lastTick = worker.posted.filter((m) => m.type === "tick").at(-1);
    expect(lastTick).toEqual({ type: "tick", remaining: 307 });
  });

  it("does not count a suspended gap as focus when paused on desktop", () => {
    const worker = createWorkerSandbox();
    worker.send({ command: "start", seconds: 10 });
    // No tick fires during the suspension, so the next interval callback has
    // not handed the gap back to targetEndTime yet.
    worker.advanceSeconds(130);
    worker.send({ command: "pause" });
    // Desktop pause keeps the last known remaining (10s), not 0 from the
    // unadjusted deadline.
    worker.send({ command: "resume" });
    worker.advanceSeconds(1);
    const lastTick = worker.posted.filter((m) => m.type === "tick").at(-1);
    expect(lastTick).toEqual({ type: "tick", remaining: 9 });
  });

  it("adopts the store's authoritative deadline on set_deadline", () => {
    const worker = createWorkerSandbox();
    worker.send({
      command: "start",
      seconds: 10,
      usesDeadlineTimer: true,
    });
    worker.advanceSeconds(2);
    worker.send({
      command: "set_deadline",
      deadlineAt: worker.nowMs + 20_000,
    });
    worker.advanceSeconds(1);

    const lastTick = worker.posted.filter((m) => m.type === "tick").at(-1);
    expect(lastTick).toEqual({ type: "tick", remaining: 19 });

    // A deadline already in the past reports completion immediately.
    worker.send({ command: "set_deadline", deadlineAt: worker.nowMs - 1 });
    expect(worker.posted.filter((m) => m.type === "done").at(-1)).toEqual({
      type: "done",
      remaining: 0,
    });
  });

  it("counts a long background gap on Android instead of treating it as suspend", () => {
    const worker = createWorkerSandbox();
    worker.send({
      command: "start",
      seconds: 600,
      usesDeadlineTimer: true,
    });
    worker.advanceSeconds(130); // screen locked / backgrounded >2 minutes

    const lastTick = worker.posted.filter((m) => m.type === "tick").at(-1);
    expect(lastTick).toEqual({ type: "tick", remaining: 470 });

    worker.send({
      command: "start",
      seconds: 10,
      usesDeadlineTimer: true,
    });
    worker.advanceSeconds(25);
    expect(worker.posted.filter((m) => m.type === "done").at(-1)).toEqual({
      type: "done",
      remaining: 0,
    });
  });

  it("counts long background gaps in Android overtime", () => {
    const worker = createWorkerSandbox();
    worker.send({
      command: "start_overtime",
      startFrom: 0,
      usesDeadlineTimer: true,
    });
    worker.advanceSeconds(5);
    worker.advanceSeconds(3600);

    const last = worker.posted.filter((m) => m.type === "overtime_tick").at(-1);
    expect(last).toEqual({ type: "overtime_tick", overtime: 3605 });
  });
});
