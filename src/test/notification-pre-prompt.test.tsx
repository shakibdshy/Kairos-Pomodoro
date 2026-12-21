import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationPrePrompt } from "@/components/timer/notification-pre-prompt";
import { useNotificationStore } from "@/features/notifications/use-notification-store";
import { setDeadlineScheduler } from "@/features/timer/deadline-scheduler";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { setPlatformOverride } from "@/lib/platform";

const db = vi.hoisted(() => ({
  getSetting: vi.fn().mockResolvedValue(null),
  setSetting: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db", () => db);

function setPermission(status: "granted" | "denied" | "unknown") {
  useNotificationStore.setState({ status, checking: false, error: null });
}

function setChoice(choice: "allowed" | "not_now" | null) {
  useNotificationStore.setState({ promptChoice: choice });
}

function setTimer(status: "idle" | "running" | "paused" | "focus_complete") {
  useTimerStore.setState({ status });
}

beforeEach(() => {
  vi.clearAllMocks();
  db.getSetting.mockResolvedValue(null);
  db.setSetting.mockClear();
  const request = useNotificationStore.getState().requestPermission;
  useNotificationStore.setState({
    status: "unknown",
    checking: false,
    error: null,
    promptChoice: null,
    // Spy on the real action path without mocking the store module.
    requestPermission: vi.fn().mockResolvedValue("granted"),
  });
  void request;
  setPlatformOverride("android");
  setTimer("idle");
});

afterEach(() => {
  setDeadlineScheduler(null);
  cleanup();
  setPlatformOverride(null);
});

describe("Android notification pre-prompt", () => {
  it("shows on the first running session before any system request", () => {
    setTimer("running");
    setPermission("denied");
    setChoice(null);

    render(<NotificationPrePrompt />);

    expect(
      screen.getByRole("dialog", { name: "Notification permission" }),
    ).toBeVisible();
    expect(screen.getByText("Allow")).toBeVisible();
    expect(screen.getByText("Not now")).toBeVisible();
    expect(
      useNotificationStore.getState().requestPermission,
    ).not.toHaveBeenCalled();
  });

  it("Allow persists the choice and only then triggers the system request", async () => {
    setTimer("running");
    setPermission("denied");
    const requestPermission = useNotificationStore.getState().requestPermission;
    render(<NotificationPrePrompt />);

    fireEvent.click(screen.getByText("Allow"));
    await vi.waitFor(() => {
      expect(db.setSetting).toHaveBeenCalledWith(
        "notification_prompt",
        "allowed",
      );
      expect(requestPermission).toHaveBeenCalledTimes(1);
    });
  });

  it("Not now dismisses without ever triggering the system request", async () => {
    setTimer("running");
    setPermission("denied");
    render(<NotificationPrePrompt />);

    fireEvent.click(screen.getByText("Not now"));
    await vi.waitFor(() => {
      expect(db.setSetting).toHaveBeenCalledWith(
        "notification_prompt",
        "not_now",
      );
    });
    expect(
      useNotificationStore.getState().requestPermission,
    ).not.toHaveBeenCalled();
  });

  it("re-arms the running phase's deadline after Allow", async () => {
    const schedulePhaseEnd = vi.fn().mockResolvedValue(undefined);
    setDeadlineScheduler({
      schedulePhaseEnd,
      cancelPhaseEnd: vi.fn().mockResolvedValue(undefined),
    });
    const deadlineAt = Date.now() + 600_000;
    useTimerStore.setState({
      status: "running",
      phase: "work",
      secondsRemaining: 600,
      totalSeconds: 600,
      deadlineAt,
    });
    setPermission("denied");
    render(<NotificationPrePrompt />);

    fireEvent.click(screen.getByText("Allow"));
    await vi.waitFor(() => {
      expect(schedulePhaseEnd).toHaveBeenCalledWith(deadlineAt, "work", 10);
    });
  });

  it("stays hidden when permission is already granted", () => {
    setTimer("running");
    setPermission("granted");
    setChoice(null);

    render(<NotificationPrePrompt />);

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays hidden after a recorded Not now choice", () => {
    setTimer("running");
    setPermission("denied");
    setChoice("not_now");

    render(<NotificationPrePrompt />);

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays hidden while the timer is idle", () => {
    setTimer("idle");
    setPermission("denied");
    setChoice(null);

    render(<NotificationPrePrompt />);

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
