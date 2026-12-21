import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelPhaseEnd,
  schedulePhaseEnd,
  setDeadlineScheduler,
} from "@/features/timer/deadline-scheduler";
import { setPlatformOverride } from "@/lib/platform";

const plugin = vi.hoisted(() => ({
  isPermissionGranted: vi.fn(),
  createChannel: vi.fn(),
  sendNotification: vi.fn(),
  cancel: vi.fn(),
  removeActive: vi.fn(),
  Schedule: {
    at: (date: Date, repeating = false, allowWhileIdle = false) => ({
      at: { date, repeating, allowWhileIdle },
      interval: undefined,
      every: undefined,
    }),
  },
}));

vi.mock("@tauri-apps/plugin-notification", () => plugin);

const T0 = new Date("2026-01-01T00:00:00.000Z").getTime();

beforeEach(() => {
  vi.clearAllMocks();
  setDeadlineScheduler(null);
  setPlatformOverride(null);
  plugin.isPermissionGranted.mockResolvedValue(true);
  plugin.createChannel.mockResolvedValue(undefined);
  plugin.sendNotification.mockResolvedValue(undefined);
  plugin.cancel.mockResolvedValue(undefined);
  plugin.removeActive.mockResolvedValue(undefined);
});

describe("deadline scheduler", () => {
  it("is a no-op off the Android deadline-timer platform", async () => {
    setPlatformOverride("desktop");
    await schedulePhaseEnd(T0 + 600_000, "work", 10);
    await cancelPhaseEnd();

    expect(plugin.isPermissionGranted).not.toHaveBeenCalled();
    expect(plugin.sendNotification).not.toHaveBeenCalled();
    expect(plugin.cancel).not.toHaveBeenCalled();
  });

  it("arms an exact-alarm notification with a channel for the deadline", async () => {
    setPlatformOverride("android");
    vi.setSystemTime(T0);

    await schedulePhaseEnd(T0 + 600_000, "work", 25);

    expect(plugin.createChannel).toHaveBeenCalledWith(
      expect.objectContaining({ id: "phase-deadline", importance: 4 }),
    );
    expect(plugin.sendNotification).toHaveBeenCalledTimes(1);
    const options = plugin.sendNotification.mock.calls[0][0];
    expect(options).toMatchObject({
      id: 1001,
      channelId: "phase-deadline",
      title: "Kairos-Pomodoro",
    });
    // Armed just after the deadline so a foreground completion can cancel it
    // before the alarm fires, and allow-while-idle so Doze cannot suppress it.
    expect(options.schedule.at.date.getTime()).toBe(T0 + 600_000 + 1500);
    expect(options.schedule.at.repeating).toBe(false);
    expect(options.schedule.at.allowWhileIdle).toBe(true);
    expect(options.body).toContain("25m focus");
  });

  it("skips scheduling without prompting when notifications are denied", async () => {
    setPlatformOverride("android");
    plugin.isPermissionGranted.mockResolvedValue(false);

    await schedulePhaseEnd(T0 + 600_000, "work", 10);

    expect(plugin.sendNotification).not.toHaveBeenCalled();
    expect(plugin.createChannel).not.toHaveBeenCalled();
  });

  it("skips a deadline that has already passed", async () => {
    setPlatformOverride("android");
    vi.setSystemTime(T0 + 700_000);

    await schedulePhaseEnd(T0 + 600_000, "work", 10);

    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("cancels both the pending alarm and a fired tray notification", async () => {
    setPlatformOverride("android");

    await cancelPhaseEnd();

    expect(plugin.cancel).toHaveBeenCalledWith([1001]);
    expect(plugin.removeActive).toHaveBeenCalledWith([{ id: 1001 }]);
  });

  it("does not arm an in-flight schedule after a cancel", async () => {
    setPlatformOverride("android");
    vi.setSystemTime(T0);
    let releaseChannel: () => void = () => {};
    plugin.createChannel.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          releaseChannel = resolve;
        }),
    );

    const scheduling = schedulePhaseEnd(T0 + 600_000, "work", 10);
    await vi.waitFor(() => {
      expect(plugin.createChannel).toHaveBeenCalled();
    });
    // Pause/Skip arrives while the native channel call is still in flight.
    await cancelPhaseEnd();
    releaseChannel();
    await scheduling;

    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("never throws when the plugin fails — the timer keeps reconciling", async () => {
    setPlatformOverride("android");
    plugin.isPermissionGranted.mockRejectedValue(new Error("no runtime"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(
      schedulePhaseEnd(T0 + 600_000, "work", 10),
    ).resolves.toBeUndefined();
    await expect(cancelPhaseEnd()).resolves.toBeUndefined();

    warn.mockRestore();
  });
});
