import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  flushLiveTimerWrites,
  type LiveTimerSnapshot,
  loadLiveTimerSnapshot,
} from "@/features/timer/live-timer-snapshot";
import { useTimerStore } from "@/features/timer/use-timer-store";
import {
  addTask,
  getSessions,
  getSetting,
  reconcileStaleSessions,
  setSetting,
  startSession,
} from "@/lib/db";
import { toLocalSqlDateTime } from "@/lib/db/sessions";
import { setPlatformOverride } from "@/lib/platform";
import { installRealDb } from "@/test/helpers/real-db";

const mockWorker = {
  postMessage: vi.fn(),
  terminate: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  onmessage: null as ((e: MessageEvent) => void) | null,
};

const scheduler = vi.hoisted(() => ({
  schedulePhaseEnd: vi.fn().mockResolvedValue(undefined),
  cancelPhaseEnd: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/features/timer/use-timer-worker", () => ({
  createTimerWorker: vi.fn(() => mockWorker),
}));

vi.mock("@/features/timer/deadline-scheduler", () => ({
  schedulePhaseEnd: scheduler.schedulePhaseEnd,
  cancelPhaseEnd: scheduler.cancelPhaseEnd,
  setDeadlineScheduler: vi.fn(),
}));

vi.mock("@/lib/notifications", () => ({
  sendNotification: vi.fn(),
  canSendNotification: vi.fn().mockResolvedValue(true),
  playChime: vi.fn(),
}));

const T0 = new Date("2026-01-01T00:00:00.000Z").getTime();

function resetStore() {
  useTimerStore.setState({
    phase: "work",
    status: "idle",
    secondsRemaining: 1500,
    totalSeconds: 1500,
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
    durations: { work: 1500, short: 300, long: 900 },
  });
}

/** Simulate the process dying and a fresh process booting: the in-memory
 *  timer state is gone, only what was persisted survives. */
async function simulateProcessDeath(): Promise<LiveTimerSnapshot | null> {
  const snapshot = await loadLiveTimerSnapshot();
  await flushLiveTimerWrites();
  resetStore();
  mockWorker.postMessage.mockClear();
  mockWorker.terminate.mockClear();
  return snapshot;
}

/** Assert a snapshot exists and narrow the type without `!`. */
function expectSnapshot(snapshot: LiveTimerSnapshot | null): LiveTimerSnapshot {
  expect(snapshot).not.toBeNull();
  if (snapshot === null) throw new Error("expected a live timer snapshot");
  return snapshot;
}

async function liveSnapshotRow(): Promise<string | null> {
  return getSetting("live_timer_snapshot");
}

describe("live timer persistence and process-death restore (real SQLite)", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    mockWorker.postMessage.mockClear();
    mockWorker.terminate.mockClear();
    scheduler.schedulePhaseEnd.mockClear();
    scheduler.cancelPhaseEnd.mockClear();
    setPlatformOverride("android");
    resetStore();
  });

  afterEach(() => {
    teardown();
    vi.useRealTimers();
    setPlatformOverride(null);
  });

  it("persists on start and updates on pause/resume/adjust, clears on finish", async () => {
    await useTimerStore.getState().start(600);
    await flushLiveTimerWrites();

    let snapshot = await loadLiveTimerSnapshot();
    expect(snapshot).toMatchObject({
      version: 1,
      sessionId: useTimerStore.getState().currentSessionId,
      phase: "work",
      status: "running",
      totalSeconds: 600,
      secondsRemaining: 600,
      deadlineAt: T0 + 600_000,
      startedAt: T0,
      activeTaskId: null,
      categoryId: null,
      customIntention: null,
    });

    vi.advanceTimersByTime(100_000);
    useTimerStore.getState().pause();
    await flushLiveTimerWrites();
    snapshot = await loadLiveTimerSnapshot();
    expect(snapshot).toMatchObject({
      status: "paused",
      secondsRemaining: 500,
      deadlineAt: null,
    });

    useTimerStore.getState().resume();
    await flushLiveTimerWrites();
    snapshot = await loadLiveTimerSnapshot();
    expect(snapshot).toMatchObject({
      status: "running",
      deadlineAt: T0 + 600_000,
    });

    useTimerStore.getState().adjustDuration(5);
    await flushLiveTimerWrites();
    snapshot = await loadLiveTimerSnapshot();
    expect(snapshot).toMatchObject({
      totalSeconds: 900,
      deadlineAt: T0 + 900_000,
    });

    await useTimerStore.getState().finishSession();
    await flushLiveTimerWrites();
    expect(await loadLiveTimerSnapshot()).toBeNull();
  });

  it("clears the snapshot on abandon, reset and phase change", async () => {
    await useTimerStore.getState().start(600);
    await flushLiveTimerWrites();
    expect(await liveSnapshotRow()).not.toBeNull();

    await useTimerStore.getState().abandonSession();
    await flushLiveTimerWrites();
    expect(await liveSnapshotRow()).toBeNull();

    await useTimerStore.getState().start(600);
    await flushLiveTimerWrites();
    useTimerStore.getState().reset();
    await flushLiveTimerWrites();
    expect(await liveSnapshotRow()).toBeNull();

    await useTimerStore.getState().start(600);
    await flushLiveTimerWrites();
    useTimerStore.getState().setPhase("short_break");
    await flushLiveTimerWrites();
    expect(await liveSnapshotRow()).toBeNull();
  });

  it("restores a running session before its deadline without touching rows", async () => {
    await useTimerStore.getState().start(600);
    await flushLiveTimerWrites();
    const sessionId = useTimerStore.getState().currentSessionId;
    const snapshot = expectSnapshot(await simulateProcessDeath());

    await useTimerStore.getState().restoreLiveTimer(snapshot, {
      now: T0 + 60_000,
    });
    await flushLiveTimerWrites();

    const state = useTimerStore.getState();
    expect(state.status).toBe("running");
    expect(state.secondsRemaining).toBe(540);
    expect(state.deadlineAt).toBe(T0 + 600_000);
    expect(state.currentSessionId).toBe(sessionId);
    expect(mockWorker.postMessage).toHaveBeenCalledWith({
      command: "start",
      seconds: 540,
      usesDeadlineTimer: true,
      deadlineAt: T0 + 600_000,
    });
    // The restored session re-arms its deadline notification.
    expect(scheduler.schedulePhaseEnd).toHaveBeenCalledWith(
      T0 + 600_000,
      "work",
      10,
    );

    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ id: sessionId, completed: 0 });
    expect(sessions[0].ended_at).toBeNull();
  });

  it("completes a deadline-passed session exactly once at its original deadline", async () => {
    const taskId = await addTask("Restored task", 4);
    useTimerStore.setState({ activeTaskId: taskId });
    await useTimerStore.getState().start(600);
    await flushLiveTimerWrites();
    const sessionId = useTimerStore.getState().currentSessionId;
    const snapshot = expectSnapshot(await simulateProcessDeath());

    // The process comes back long after the deadline passed.
    await useTimerStore.getState().restoreLiveTimer(snapshot, {
      now: T0 + 700_000,
    });
    await flushLiveTimerWrites();

    // One row, completed at the original deadline with deadline-based focused
    // time — not at the launch moment, and not inflated by the dead overtime.
    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      id: sessionId,
      duration_sec: 600,
      completed: 1,
      ended_at: toLocalSqlDateTime(T0 + 600_000),
    });

    const state = useTimerStore.getState();
    expect(state.status).toBe("focus_complete");
    expect(state.currentSessionId).toBeNull();
    expect(state.overtimeSeconds).toBe(0);
    expect(state.overtimeAnchorAt).toBe(T0 + 600_000);
    expect(await loadLiveTimerSnapshot()).toBeNull();
    // Restoring an expired deadline is completion, not a user exit: the
    // armed alarm (or the tray alert it already posted) is the true deadline
    // alert and must not be cancelled.
    expect(scheduler.cancelPhaseEnd).not.toHaveBeenCalled();

    // The task's pomo count moved exactly once.
    const tasks = await getTasksFor(taskId);

    // Reopening again (second launch) must not re-record anything.
    const again = await simulateProcessDeath();
    expect(again).toBeNull();
    await useTimerStore.getState().restoreLiveTimer(snapshot, {
      now: T0 + 800_000,
    });
    await flushLiveTimerWrites();
    expect(await getSessions()).toHaveLength(1);
    expect(await getTasksFor(taskId)).toMatchObject(tasks);
  });

  it("restores a paused session frozen, and the stale sweep keeps its row", async () => {
    await useTimerStore.getState().start(600);
    vi.advanceTimersByTime(100_000);
    useTimerStore.getState().pause();
    await flushLiveTimerWrites();
    const sessionId = useTimerStore.getState().currentSessionId;
    const snapshot = expectSnapshot(await simulateProcessDeath());

    const later = T0 + 3_600_000;
    await useTimerStore.getState().restoreLiveTimer(snapshot, { now: later });
    await flushLiveTimerWrites();

    const state = useTimerStore.getState();
    expect(state.status).toBe("paused");
    expect(state.secondsRemaining).toBe(500);
    expect(state.deadlineAt).toBeNull();
    // No alarm may fire mid-pause.
    expect(scheduler.cancelPhaseEnd).toHaveBeenCalled();

    // The stale sweep runs on every launch; the live row must survive it.
    expect(await reconcileStaleSessions(sessionId)).toBe(0);
    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].ended_at).toBeNull();

    // Resuming anchors a fresh deadline at the resume moment, excluding the
    // paused wall time. Resume reads the wall clock, so move it to "now".
    vi.setSystemTime(later);
    useTimerStore.getState().resume();
    expect(useTimerStore.getState().deadlineAt).toBe(later + 500_000);
    // A restored paused session has no worker; Resume must create one anchored
    // to the same deadline or the visible countdown never ticks or completes.
    expect(mockWorker.postMessage).toHaveBeenCalledWith({
      command: "start",
      seconds: 500,
      usesDeadlineTimer: true,
      deadlineAt: later + 500_000,
    });
  });

  it("restores a session that died during overtime and resumes its accrual", async () => {
    await useTimerStore.getState().start(600);
    vi.advanceTimersByTime(600_000);
    useTimerStore.getState().reconcile({ now: T0 + 600_000, foreground: true });
    await flushLiveTimerWrites();
    const sessionId = useTimerStore.getState().currentSessionId;
    const snapshot = expectSnapshot(await simulateProcessDeath());
    expect(snapshot.status).toBe("focus_complete");

    // The process comes back two minutes into what would have been overtime.
    await useTimerStore.getState().restoreLiveTimer(snapshot, {
      now: T0 + 720_000,
    });
    await flushLiveTimerWrites();

    const state = useTimerStore.getState();
    expect(state.status).toBe("focus_complete");
    expect(state.overtimeSeconds).toBe(120);
    expect(state.overtimeAnchorAt).toBe(T0 + 600_000);
    expect(state.currentSessionId).toBe(sessionId);
    expect(mockWorker.postMessage).toHaveBeenCalledWith({
      command: "start_overtime",
      startFrom: 120,
      usesDeadlineTimer: true,
    });
    // The phase already ended: the alarm (which fired at the deadline while
    // the process was dead) stays in the tray for the user until the session
    // is resolved — restoring must not strip it.
    expect(scheduler.cancelPhaseEnd).not.toHaveBeenCalled();

    // Finishing records planned time plus the live overtime, exactly once.
    await useTimerStore.getState().finishSession();
    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ duration_sec: 720, completed: 1 });
    expect(await loadLiveTimerSnapshot()).toBeNull();
  });

  it("drops stale unclean-exit rows but never the snapshot's live row", async () => {
    await useTimerStore.getState().start(600);
    await flushLiveTimerWrites();
    const liveId = useTimerStore.getState().currentSessionId;
    const staleId = await startSession(null, "work");

    expect(await reconcileStaleSessions(liveId)).toBe(1);
    const sessions = await getSessions();
    expect(sessions.map((s) => s.id)).toEqual([liveId]);
    expect(staleId).not.toBe(liveId);
  });

  it("ignores a corrupt snapshot and lets the sweep recover", async () => {
    const stranded = await startSession(null, "work");
    await setSetting("live_timer_snapshot", "{not json");

    expect(await loadLiveTimerSnapshot()).toBeNull();
    expect(await reconcileStaleSessions(null)).toBe(1);
    expect(await getSessions()).toHaveLength(0);
    expect(stranded).toBeGreaterThan(0);
  });
});

async function getTasksFor(
  taskId: number,
): Promise<{ completed_pomos: number }> {
  const { getTasks } = await import("@/lib/db");
  const tasks = await getTasks();
  const task = tasks.find((t) => t.id === taskId);
  if (!task) throw new Error(`task ${taskId} not found`);
  return { completed_pomos: task.completed_pomos };
}
