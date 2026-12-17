import { describe, expect, it, vi } from "vitest";
import { timerWorkerCode } from "@/features/timer/use-timer-worker";

/** Same sandbox as use-timer-worker.test.ts: evaluate the script against a fake self. */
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
    get tick() {
      return tick;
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
    lastOfType(type: string) {
      return posted.filter((m) => m.type === type).at(-1);
    },
  };
}

describe("focused time accounting", () => {
  it("counts real elapsed overtime, not the number of ticks", () => {
    const worker = createWorkerSandbox();
    worker.send({ command: "start_overtime", startFrom: 0 });

    // One coalesced callback after five seconds is still five seconds of focus.
    worker.advanceSeconds(5);

    expect(worker.lastOfType("overtime_tick")).toEqual({
      type: "overtime_tick",
      overtime: 5,
    });
  });

  it("gives the same overtime whether ticks are coalesced or not", () => {
    const stepped = createWorkerSandbox();
    stepped.send({ command: "start_overtime", startFrom: 0 });
    for (let i = 0; i < 5; i++) stepped.advanceSeconds(1);

    const coalesced = createWorkerSandbox();
    coalesced.send({ command: "start_overtime", startFrom: 0 });
    coalesced.advanceSeconds(5);

    expect(stepped.lastOfType("overtime_tick")).toEqual(
      coalesced.lastOfType("overtime_tick"),
    );
  });

  it("excludes a suspended gap from overtime", () => {
    const worker = createWorkerSandbox();
    worker.send({ command: "start_overtime", startFrom: 0 });
    worker.advanceSeconds(1); // one second of real overtime

    worker.advanceSeconds(3600); // the machine slept for an hour

    const last = worker.lastOfType("overtime_tick") as { overtime: number };
    expect(last.overtime).toBe(1);
  });

  it("excludes a suspended gap from the countdown", () => {
    const worker = createWorkerSandbox();
    worker.send({ command: "start", seconds: 600 });
    worker.advanceSeconds(2); // remaining 598

    worker.advanceSeconds(3600); // the machine slept for an hour

    expect(worker.lastOfType("tick")).toEqual({ type: "tick", remaining: 598 });
  });

  it("keeps counting after a suspended gap rather than stopping", () => {
    const worker = createWorkerSandbox();
    worker.send({ command: "start", seconds: 600 });
    worker.advanceSeconds(2);
    worker.advanceSeconds(3600); // suspended, given back
    worker.advanceSeconds(3); // normal ticking resumes

    expect(worker.lastOfType("tick")).toEqual({ type: "tick", remaining: 595 });
  });

  it("credits overtime from the moment the countdown actually ended", () => {
    // A hidden window can delay the "done" tick well past the deadline; the
    // span between deadline and tick is real overtime, not lost time.
    const worker = createWorkerSandbox();
    worker.send({ command: "start", seconds: 10 });
    worker.advanceSeconds(25);
    worker.send({ command: "start_overtime", startFrom: 0 });
    worker.advanceSeconds(0);

    expect(worker.lastOfType("overtime_tick")).toEqual({
      type: "overtime_tick",
      overtime: 15,
    });
  });

  it("does not count paused time as overtime", () => {
    const worker = createWorkerSandbox();
    worker.send({ command: "start_overtime", startFrom: 0 });
    worker.advanceSeconds(2); // overtime 2
    worker.send({ command: "pause" });

    // No ticks fire while paused, and resuming re-anchors to now.
    worker.advanceSeconds(600);
    worker.send({ command: "resume" });
    worker.advanceSeconds(1);

    expect(worker.lastOfType("overtime_tick")).toEqual({
      type: "overtime_tick",
      overtime: 3,
    });
  });
});
