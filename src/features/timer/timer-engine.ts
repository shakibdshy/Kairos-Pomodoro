import { createTimerWorker } from "@/features/timer/use-timer-worker";

export interface TimerEngineOptions {
  usesDeadlineTimer?: boolean;
  /** Restore seam: restart a countdown against its original deadline instead
   *  of now + seconds, so a process-death restore stays on the same anchor. */
  deadlineAt?: number;
}

export interface TimerEngineCallbacks {
  onTick: (remaining: number) => void;
  onDone: () => void;
  onOvertimeTick: (overtime: number) => void;
}

export class TimerEngine {
  private worker: Worker | null = null;
  private callbacks: TimerEngineCallbacks | null = null;

  setCallbacks(cb: TimerEngineCallbacks) {
    this.callbacks = cb;
  }

  start(seconds: number, options?: TimerEngineOptions) {
    this.terminate();

    const worker = createTimerWorker();
    worker.onmessage = (e: MessageEvent) => {
      const { type, remaining, overtime } = e.data;
      if (type === "tick") this.callbacks?.onTick(remaining);
      if (type === "done") this.callbacks?.onDone();
      if (type === "overtime_tick") this.callbacks?.onOvertimeTick(overtime);
    };
    const startMessage: Record<string, unknown> = {
      command: "start",
      seconds,
      usesDeadlineTimer: options?.usesDeadlineTimer ?? false,
    };
    if (options?.deadlineAt !== undefined) {
      startMessage.deadlineAt = options.deadlineAt;
    }
    worker.postMessage(startMessage);
    this.worker = worker;
  }

  pause() {
    this.worker?.postMessage({ command: "pause" });
  }

  resume() {
    this.worker?.postMessage({ command: "resume" });
  }

  addTime(seconds: number) {
    if (this.worker) {
      this.worker.postMessage({ command: "add_time", seconds });
    }
  }

  setDeadline(deadlineAt: number) {
    if (this.worker) {
      this.worker.postMessage({ command: "set_deadline", deadlineAt });
    }
  }

  startOvertime(startFrom = 0, options?: TimerEngineOptions) {
    this.terminateWorker();
    const worker = createTimerWorker();
    worker.onmessage = (e: MessageEvent) => {
      const { type, overtime } = e.data;
      if (type === "overtime_tick") this.callbacks?.onOvertimeTick(overtime);
      if (type === "done") this.callbacks?.onDone();
    };
    worker.postMessage({
      command: "start_overtime",
      startFrom,
      usesDeadlineTimer: options?.usesDeadlineTimer ?? false,
    });
    this.worker = worker;
  }

  private terminateWorker() {
    this.worker?.terminate();
    this.worker = null;
  }

  terminate() {
    this.terminateWorker();
  }

  isRunning(): boolean {
    return this.worker !== null;
  }
}
