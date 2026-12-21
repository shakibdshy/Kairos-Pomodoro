import { beforeEach, describe, expect, it, vi } from "vitest";
import { useTimerStore } from "@/features/timer/use-timer-store";
import {
  DEFAULT_LONG_BREAK_SEC,
  DEFAULT_SHORT_BREAK_SEC,
  DEFAULT_WORK_SEC,
} from "@/lib/constants";
import { setPlatformOverride } from "@/lib/platform";

const mocks = vi.hoisted(() => ({
  worker: {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    onmessage: null as ((e: MessageEvent) => void) | null,
  },
  settings: { autoStartBreaks: false },
  scheduler: {
    schedulePhaseEnd: vi.fn().mockResolvedValue(undefined),
    cancelPhaseEnd: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/features/timer/use-timer-worker", () => ({
  createTimerWorker: vi.fn(() => mocks.worker),
}));

vi.mock("@/features/timer/deadline-scheduler", () => ({
  schedulePhaseEnd: mocks.scheduler.schedulePhaseEnd,
  cancelPhaseEnd: mocks.scheduler.cancelPhaseEnd,
  setDeadlineScheduler: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  getSetting: vi.fn().mockResolvedValue("true"),
  setSetting: vi.fn().mockResolvedValue(undefined),
  getSettings: vi.fn().mockResolvedValue({}),
  getTasks: vi.fn().mockResolvedValue([]),
  getCategory: vi.fn().mockResolvedValue(null),
  addSession: vi.fn().mockResolvedValue(1),
  startSession: vi.fn().mockResolvedValue(1),
  finishSession: vi.fn().mockResolvedValue(undefined),
  closeSession: vi.fn().mockResolvedValue(undefined),
  abandonSession: vi.fn().mockResolvedValue(undefined),
  getSession: vi.fn().mockResolvedValue(null),
  claimSessionPomoCompletion: vi.fn().mockResolvedValue(true),
  deleteSetting: vi.fn().mockResolvedValue(undefined),
  incrementTaskPomos: vi.fn().mockResolvedValue(undefined),
  getSessionsByDateRange: vi.fn().mockResolvedValue([]),
  getSessions: vi.fn().mockResolvedValue([]),
  getDailySummary: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/notifications", () => ({
  sendNotification: vi.fn(),
  canSendNotification: vi.fn().mockResolvedValue(true),
  playChime: vi.fn(),
}));

vi.mock("@/features/settings/use-settings-store", () => ({
  useSettingsStore: {
    getState: vi.fn(() => ({ settings: mocks.settings })),
  },
}));

const T0 = new Date("2026-01-01T00:00:00.000Z").getTime();

function resetTimer() {
  useTimerStore.setState({
    phase: "work",
    status: "idle",
    secondsRemaining: DEFAULT_WORK_SEC,
    totalSeconds: DEFAULT_WORK_SEC,
    completedPomos: 0,
    activeTaskId: null,
    currentSessionId: null,
    startedAt: null,
    selectedCategory: null,
    customIntention: null,
    overtimeSeconds: 0,
    deadlineAt: null,
    overtimeAnchorAt: null,
    lastObservedAt: null,
    durations: {
      work: DEFAULT_WORK_SEC,
      short: DEFAULT_SHORT_BREAK_SEC,
      long: DEFAULT_LONG_BREAK_SEC,
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  mocks.settings.autoStartBreaks = false;
  mocks.worker.onmessage = null;
  setPlatformOverride("android");
  resetTimer();
});

describe("timer store on Android deadline semantics", () => {
  it("starts the worker in deadline mode and accounts for background time as focused", async () => {
    await useTimerStore.getState().start(600);

    expect(mocks.worker.postMessage).toHaveBeenCalledWith({
      command: "start",
      seconds: 600,
      usesDeadlineTimer: true,
    });
    expect(useTimerStore.getState().deadlineAt).toBe(T0 + 600_000);

    vi.advanceTimersByTime(130_000); // >2 minutes backgrounded
    useTimerStore
      .getState()
      .reconcile({ now: T0 + 130_000, foreground: false });

    const state = useTimerStore.getState();
    expect(state.status).toBe("running");
    expect(state.secondsRemaining).toBe(470);
    expect(state.deadlineAt).toBe(T0 + 600_000);
  });

  it("excludes paused wall time and resumes from the frozen remaining", async () => {
    await useTimerStore.getState().start(600);
    vi.advanceTimersByTime(100_000);

    useTimerStore.getState().pause();
    expect(useTimerStore.getState().status).toBe("paused");
    expect(useTimerStore.getState().secondsRemaining).toBe(500);
    expect(useTimerStore.getState().deadlineAt).toBeNull();

    vi.advanceTimersByTime(1_000_000);
    useTimerStore.getState().reconcile({ foreground: false });
    expect(useTimerStore.getState().secondsRemaining).toBe(500);

    useTimerStore.getState().resume();
    expect(useTimerStore.getState().status).toBe("running");
    expect(useTimerStore.getState().deadlineAt).toBe(T0 + 1_600_000);

    vi.advanceTimersByTime(100_000);
    useTimerStore.getState().reconcile({ foreground: true });
    expect(useTimerStore.getState().secondsRemaining).toBe(400);
  });

  it("shifts the deadline when adjusting time while running or paused", async () => {
    await useTimerStore.getState().start(600);
    vi.advanceTimersByTime(100_000);

    useTimerStore.getState().adjustDuration(5);
    let state = useTimerStore.getState();
    expect(state.totalSeconds).toBe(600 - 500 + 800);
    expect(state.secondsRemaining).toBe(800);
    expect(state.deadlineAt).toBe(T0 + 900_000);

    useTimerStore.getState().pause();
    useTimerStore.getState().adjustDuration(-5);
    state = useTimerStore.getState();
    expect(state.status).toBe("paused");
    expect(state.deadlineAt).toBeNull();
  });

  it("completes late with overtime anchored to the deadline when observed in the background", async () => {
    mocks.settings.autoStartBreaks = true;
    await useTimerStore.getState().start(600);
    vi.advanceTimersByTime(700_000);

    useTimerStore.getState().reconcile({
      now: T0 + 700_000,
      foreground: false,
    });

    const state = useTimerStore.getState();
    expect(state.status).toBe("focus_complete");
    expect(state.secondsRemaining).toBe(0);
    expect(state.overtimeSeconds).toBe(100);
    expect(state.overtimeAnchorAt).toBe(T0 + 600_000);
    expect(state.phase).toBe("work");
    expect(mocks.worker.postMessage).toHaveBeenCalledWith({
      command: "start_overtime",
      startFrom: 100,
      usesDeadlineTimer: true,
    });
  });

  it("continues accruing overtime on the wall clock across background gaps", async () => {
    await useTimerStore.getState().start(600);
    vi.advanceTimersByTime(700_000);
    useTimerStore.getState().reconcile({
      now: T0 + 700_000,
      foreground: false,
    });
    vi.advanceTimersByTime(60_000);
    useTimerStore.getState().reconcile({
      now: T0 + 760_000,
      foreground: false,
    });

    expect(useTimerStore.getState().overtimeSeconds).toBe(160);
  });

  it("auto-starts breaks only when completion is observed in the foreground", async () => {
    mocks.settings.autoStartBreaks = true;
    await useTimerStore.getState().start(600);
    vi.advanceTimersByTime(600_000);

    useTimerStore.getState().reconcile({
      now: T0 + 600_000,
      foreground: true,
    });

    const state = useTimerStore.getState();
    expect(state.phase).toBe("short_break");
    expect(state.status).toBe("running");
    expect(state.completedPomos).toBe(1);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.worker.postMessage).toHaveBeenLastCalledWith({
      command: "start",
      seconds: DEFAULT_SHORT_BREAK_SEC,
      usesDeadlineTimer: true,
    });
    // Automatic advancement is not a user Skip: no second system alert and
    // the completed phase's armed deadline alarm is not cancelled.
    const { sendNotification } = await import("@/lib/notifications");
    expect(sendNotification).not.toHaveBeenCalled();
    expect(mocks.scheduler.cancelPhaseEnd).not.toHaveBeenCalled();
  });

  it("does not auto-start a break after background completion", async () => {
    mocks.settings.autoStartBreaks = true;
    await useTimerStore.getState().start(600);
    vi.advanceTimersByTime(600_000);

    useTimerStore.getState().reconcile({
      now: T0 + 600_000,
      foreground: false,
    });

    const state = useTimerStore.getState();
    expect(state.phase).toBe("work");
    expect(state.status).toBe("focus_complete");
    expect(state.completedPomos).toBe(0);
  });
});

describe("deadline notification scheduling across timer transitions", () => {
  it("schedules on start with the deadline, phase and duration", async () => {
    await useTimerStore.getState().start(600);

    expect(mocks.scheduler.schedulePhaseEnd).toHaveBeenCalledWith(
      T0 + 600_000,
      "work",
      10,
    );
    expect(mocks.scheduler.cancelPhaseEnd).not.toHaveBeenCalled();
  });

  it("cancels on pause and re-arms on resume", async () => {
    await useTimerStore.getState().start(600);
    mocks.scheduler.schedulePhaseEnd.mockClear();

    useTimerStore.getState().pause();
    expect(mocks.scheduler.cancelPhaseEnd).toHaveBeenCalled();

    // Paused at T0 with the full 600s frozen, resumed 100s later: the new
    // deadline anchors at the resume moment plus the frozen remaining.
    vi.advanceTimersByTime(100_000);
    useTimerStore.getState().resume();
    expect(mocks.scheduler.schedulePhaseEnd).toHaveBeenCalledWith(
      T0 + 700_000,
      "work",
      10,
    );
  });

  it("moves the alarm with a running adjustment and cancels while paused", async () => {
    await useTimerStore.getState().start(600);
    vi.advanceTimersByTime(100_000);
    mocks.scheduler.schedulePhaseEnd.mockClear();

    useTimerStore.getState().adjustDuration(5);
    expect(mocks.scheduler.schedulePhaseEnd).toHaveBeenCalledTimes(1);
    expect(mocks.scheduler.schedulePhaseEnd).toHaveBeenLastCalledWith(
      T0 + 900_000,
      "work",
      15,
    );

    useTimerStore.getState().pause();
    useTimerStore.getState().adjustDuration(-5);
    // Adjusting while paused must not re-arm an alarm.
    expect(mocks.scheduler.schedulePhaseEnd).toHaveBeenCalledTimes(1);
    expect(mocks.scheduler.cancelPhaseEnd).toHaveBeenCalled();
  });

  it("cancels on skip, reset, phase change, finish, abandon and end-without-break", async () => {
    await useTimerStore.getState().start(600);
    useTimerStore.getState().skip();
    expect(mocks.scheduler.cancelPhaseEnd).toHaveBeenCalledTimes(1);

    await useTimerStore.getState().start(600);
    mocks.scheduler.cancelPhaseEnd.mockClear();
    useTimerStore.getState().reset();
    expect(mocks.scheduler.cancelPhaseEnd).toHaveBeenCalledTimes(1);

    await useTimerStore.getState().start(600);
    mocks.scheduler.cancelPhaseEnd.mockClear();
    useTimerStore.getState().setPhase("short_break");
    expect(mocks.scheduler.cancelPhaseEnd).toHaveBeenCalledTimes(1);

    await useTimerStore.getState().start(600);
    mocks.scheduler.cancelPhaseEnd.mockClear();
    await useTimerStore.getState().finishSession();
    expect(mocks.scheduler.cancelPhaseEnd).toHaveBeenCalledTimes(1);

    await useTimerStore.getState().start(600);
    mocks.scheduler.cancelPhaseEnd.mockClear();
    await useTimerStore.getState().abandonSession();
    expect(mocks.scheduler.cancelPhaseEnd).toHaveBeenCalledTimes(1);

    useTimerStore.setState({ status: "focus_complete", secondsRemaining: 0 });
    mocks.scheduler.cancelPhaseEnd.mockClear();
    await useTimerStore.getState().endWithoutBreak();
    expect(mocks.scheduler.cancelPhaseEnd).toHaveBeenCalledTimes(1);
  });

  it("keeps the armed alarm through completion — it is the deadline alert", async () => {
    await useTimerStore.getState().start(600);
    vi.advanceTimersByTime(600_000);
    mocks.scheduler.cancelPhaseEnd.mockClear();

    // Foreground or background, completion must not cancel the alarm (the
    // chime carries the foreground; the alarm carries the background) and
    // must not send a second Android system notification.
    useTimerStore.getState().reconcile({
      now: T0 + 600_000,
      foreground: true,
    });
    expect(mocks.scheduler.cancelPhaseEnd).not.toHaveBeenCalled();

    vi.advanceTimersByTime(60_000);
    useTimerStore.getState().reconcile({
      now: T0 + 660_000,
      foreground: false,
    });
    expect(mocks.scheduler.cancelPhaseEnd).not.toHaveBeenCalled();
  });
});
