import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNotificationStore } from "@/features/notifications/use-notification-store";
import { useTimerNotification } from "@/features/system/use-timer-notification";
import { useTaskStore } from "@/features/tasks/use-task-store";
import { useTimerStore } from "@/features/timer/use-timer-store";

function Harness() {
  useTimerNotification();
  return null;
}

function makeBridge() {
  return {
    setTheme: vi.fn(),
    getInsets: vi.fn(() => '{"top":0,"right":0,"bottom":0,"left":0}'),
    showTimerNotification: vi.fn(),
    hideTimerNotification: vi.fn(),
    timerNotificationReady: vi.fn(),
  };
}

function lastPayload(bridge: ReturnType<typeof makeBridge>) {
  const calls = bridge.showTimerNotification.mock.calls;
  return JSON.parse(String(calls[calls.length - 1]?.[0] ?? "{}"));
}

beforeEach(() => {
  vi.clearAllMocks();
  useNotificationStore.setState({ status: "granted", checking: false });
  useTaskStore.setState({ tasks: [] });
  useTimerStore.setState({
    status: "idle",
    phase: "work",
    deadlineAt: null,
    overtimeAnchorAt: null,
    secondsRemaining: 1500,
    activeTaskId: null,
    customIntention: null,
    selectedCategory: null,
  });
});

afterEach(() => {
  cleanup();
  delete window.KairosNative;
  delete window.__kairosNotificationAction;
  useNotificationStore.setState({ status: "unknown", checking: false });
  useTimerStore.setState({
    status: "idle",
    deadlineAt: null,
    overtimeAnchorAt: null,
  });
});

describe("useTimerNotification", () => {
  it("posts a live running notification and updates pause/idle states", () => {
    const bridge = makeBridge();
    window.KairosNative = bridge;
    render(<Harness />);

    const deadlineAt = Date.now() + 60_000;
    act(() => {
      useTimerStore.setState({
        status: "running",
        phase: "work",
        deadlineAt,
        secondsRemaining: 60,
      });
    });

    expect(bridge.timerNotificationReady).toHaveBeenCalled();
    expect(bridge.showTimerNotification).toHaveBeenCalled();
    expect(lastPayload(bridge)).toMatchObject({
      status: "running",
      phase: "work",
      phaseLabel: "Focus",
      title: "Focus",
      deadlineAt,
    });

    act(() => {
      useTimerStore.setState({
        status: "paused",
        deadlineAt: null,
        secondsRemaining: 42,
      });
    });
    expect(lastPayload(bridge)).toMatchObject({
      status: "paused",
      remainingSeconds: 42,
    });

    act(() => {
      useTimerStore.setState({ status: "idle", secondsRemaining: 1500 });
    });
    expect(bridge.hideTimerNotification).toHaveBeenCalled();
  });

  it("uses the active task name and ignores updates when permission is denied", () => {
    const bridge = makeBridge();
    window.KairosNative = bridge;
    useNotificationStore.setState({ status: "denied" });
    useTaskStore.setState({
      tasks: [
        {
          id: 7,
          name: "Write the launch plan",
          project: "Work",
          priority: "medium",
          category_id: null,
          estimated_pomos: 3,
          completed_pomos: 0,
          created_at: "2026-12-24 00:00:00",
        } as never,
      ],
    });
    useTimerStore.setState({
      activeTaskId: 7,
      deadlineAt: Date.now() + 60_000,
      status: "running",
    });
    render(<Harness />);
    expect(bridge.showTimerNotification).not.toHaveBeenCalled();

    act(() => {
      useNotificationStore.setState({ status: "granted" });
    });
    expect(lastPayload(bridge).title).toBe("Write the launch plan");
  });

  it("routes native pause/resume actions into the timer store", () => {
    window.KairosNative = makeBridge();
    const pause = vi
      .spyOn(useTimerStore.getState(), "pause")
      .mockImplementation(() => {});
    const resume = vi
      .spyOn(useTimerStore.getState(), "resume")
      .mockImplementation(() => {});
    render(<Harness />);

    act(() => {
      window.__kairosNotificationAction?.({ action: "pause" });
      window.__kairosNotificationAction?.({ action: "resume" });
    });
    expect(pause).toHaveBeenCalledTimes(1);
    expect(resume).toHaveBeenCalledTimes(1);
    pause.mockRestore();
    resume.mockRestore();
  });
});
