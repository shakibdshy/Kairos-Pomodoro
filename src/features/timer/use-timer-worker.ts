// Exported for unit tests: the script runs inside a Web Worker, so the tests
// evaluate it against a sandboxed `self` instead of instantiating a Worker.
export const timerWorkerCode = `
  let interval = null;
  let remaining = 0;
  let overtime = 0;
  let targetEndTime = 0;
  let overtimeAnchor = 0;
  let suspendedMs = 0;
  let lastTickAt = 0;
  // Android anchors a running session to its wall-clock deadline: background,
  // lock and Doze time count as focused time, so long gaps are not excluded.
  let usesDeadlineTimer = false;

  // A single gap longer than this means the machine was suspended or the timer
  // was frozen, not that the user kept focusing. Throttled ticks (about one per
  // minute in a hidden window) stay under it and still count.
  const SUSPENDED_GAP_MS = 120000;

  function computeRemaining() {
    return Math.max(0, Math.ceil((targetEndTime - Date.now()) / 1000));
  }

  function startCountdown() {
    clearInterval(interval);
    lastTickAt = Date.now();
    interval = setInterval(() => {
      const now = Date.now();
      const gap = lastTickAt === 0 ? 0 : now - lastTickAt;
      lastTickAt = now;
      if (!usesDeadlineTimer && gap > SUSPENDED_GAP_MS) {
        // Suspended: the countdown was not running, so hand the time back.
        targetEndTime += gap;
      }
      remaining = computeRemaining();
      if (remaining <= 0) {
        clearInterval(interval);
        interval = null;
        self.postMessage({ type: "done", remaining: 0 });
      } else {
        self.postMessage({ type: "tick", remaining });
      }
    }, 1000);
  }

  function startOvertime() {
    clearInterval(interval);
    // Overtime is anchored to the wall clock, not incremented per callback, so
    // coalesced ticks cannot undercount it. Suspended spans are dropped.
    // When the countdown just completed, anchor at the deadline itself: a
    // throttled hidden window can delay the "done" tick, and the seconds
    // between the deadline and that tick are real overtime.
    overtimeAnchor =
      overtime === 0 && targetEndTime > 0
        ? targetEndTime
        : Date.now() - overtime * 1000;
    suspendedMs = 0;
    lastTickAt = Date.now();
    interval = setInterval(() => {
      const now = Date.now();
      const gap = lastTickAt === 0 ? 0 : now - lastTickAt;
      lastTickAt = now;
      if (!usesDeadlineTimer && gap > SUSPENDED_GAP_MS) suspendedMs += gap;
      overtime = Math.max(
        0,
        Math.floor((now - overtimeAnchor - suspendedMs) / 1000),
      );
      self.postMessage({ type: "overtime_tick", overtime });
    }, 1000);
  }

  self.onmessage = (e) => {
    if (e.data.command === "start") {
      remaining = e.data.seconds;
      overtime = 0;
      usesDeadlineTimer = !!e.data.usesDeadlineTimer;
      // A process-death restore passes the original deadline so the restored
      // countdown stays anchored where the session left off; a normal start
      // anchors to now.
      targetEndTime =
        typeof e.data.deadlineAt === "number"
          ? e.data.deadlineAt
          : Date.now() + remaining * 1000;
      startCountdown();
    }

    if (e.data.command === "pause") {
      // Only the deadline timer may recompute here. On desktop the worker's
      // targetEndTime can still include a suspended gap the interval callback
      // has not handed back yet, so recomputing would count sleep as focus.
      if (interval && usesDeadlineTimer) remaining = computeRemaining();
      clearInterval(interval);
      interval = null;
    }

    if (e.data.command === "resume") {
      if (overtime > 0) {
        startOvertime();
      } else {
        targetEndTime = Date.now() + remaining * 1000;
        startCountdown();
      }
    }

    if (e.data.command === "stop") {
      clearInterval(interval);
      interval = null;
      remaining = 0;
      overtime = 0;
      targetEndTime = 0;
    }

    if (e.data.command === "start_overtime") {
      overtime = e.data.startFrom || 0;
      usesDeadlineTimer = !!e.data.usesDeadlineTimer;
      startOvertime();
    }

    if (e.data.command === "set_deadline") {
      // The store's reconciled policy deadline is authoritative: replace the
      // worker's own copy so resume/adjustments cannot drift from it.
      if (typeof e.data.deadlineAt === "number") {
        targetEndTime = e.data.deadlineAt;
        remaining = computeRemaining();
        if (interval) {
          if (remaining <= 0) {
            clearInterval(interval);
            interval = null;
            self.postMessage({ type: "done", remaining: 0 });
          } else {
            self.postMessage({ type: "tick", remaining });
          }
        }
      }
    }

    if (e.data.command === "add_time") {
      if (interval) {
        targetEndTime += e.data.seconds * 1000;
        remaining = computeRemaining();
        self.postMessage({ type: "tick", remaining });
      } else {
        // Paused: carry the adjustment so Resume honors it, but keep the
        // countdown frozen — the wall-clock deadline is stale while paused,
        // so it must not be consulted.
        remaining = Math.max(0, remaining + e.data.seconds);
      }
    }
  };
`;

const blob = new Blob([timerWorkerCode], { type: "application/javascript" });

export function createTimerWorker(): Worker {
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  return worker;
}
