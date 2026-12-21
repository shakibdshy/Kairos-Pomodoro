import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNotificationStore } from "@/features/notifications/use-notification-store";
import { useSettingsStore } from "@/features/settings/use-settings-store";
import { sendNotification } from "@/lib/notifications";
import { setPlatformOverride } from "@/lib/platform";

const plugin = vi.hoisted(() => ({
  isPermissionGranted: vi.fn(),
  requestPermission: vi.fn(),
  sendNotification: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-notification", () => plugin);

const db = vi.hoisted(() => ({
  getSetting: vi.fn().mockResolvedValue(null),
  setSetting: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db", () => db);

function makeTauri() {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
}

beforeEach(() => {
  vi.clearAllMocks();
  db.getSetting.mockResolvedValue(null);
  plugin.isPermissionGranted.mockResolvedValue(false);
  plugin.requestPermission.mockResolvedValue("granted");
  plugin.sendNotification.mockResolvedValue(undefined);
  setPlatformOverride(null);
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  useNotificationStore.setState({
    status: "unknown",
    checking: false,
    error: null,
    promptChoice: null,
  });
});

describe("notification permission store", () => {
  it("on Android requests POST_NOTIFICATIONS directly — never the send-to-trigger hack", async () => {
    makeTauri();
    setPlatformOverride("android");

    const result = await useNotificationStore.getState().requestPermission();

    expect(result).toBe("granted");
    expect(plugin.requestPermission).toHaveBeenCalledTimes(1);
    expect(plugin.sendNotification).not.toHaveBeenCalled();
    expect(useNotificationStore.getState().status).toBe("granted");
  });

  it("on Android a denied system request reports denied without breaking anything", async () => {
    makeTauri();
    setPlatformOverride("android");
    plugin.requestPermission.mockResolvedValue("denied");

    const result = await useNotificationStore.getState().requestPermission();

    expect(result).toBe("denied");
    expect(useNotificationStore.getState().status).toBe("denied");
    expect(useNotificationStore.getState().error).toBeNull();
  });

  it("on desktop keeps the existing send-to-trigger behavior", async () => {
    makeTauri();
    setPlatformOverride("desktop");

    const result = await useNotificationStore.getState().requestPermission();

    expect(result).toBe("granted");
    expect(plugin.sendNotification).toHaveBeenCalledTimes(1);
    expect(plugin.requestPermission).not.toHaveBeenCalled();
  });

  it("records and reloads the pre-prompt choice", async () => {
    await useNotificationStore.getState().recordPromptChoice("not_now");
    expect(db.setSetting).toHaveBeenCalledWith(
      "notification_prompt",
      "not_now",
    );
    expect(useNotificationStore.getState().promptChoice).toBe("not_now");

    db.getSetting.mockResolvedValue("allowed");
    await useNotificationStore.getState().loadPromptChoice();
    expect(useNotificationStore.getState().promptChoice).toBe("allowed");

    db.getSetting.mockResolvedValue("garbage");
    await useNotificationStore.getState().loadPromptChoice();
    expect(useNotificationStore.getState().promptChoice).toBeNull();
  });
});

describe("automatic notification senders on Android", () => {
  beforeEach(() => {
    useSettingsStore.setState({
      settings: {
        ...useSettingsStore.getState().settings,
        soundEnabled: false,
      },
    });
  });

  it("never requests permission when permission is off (Not now is respected)", async () => {
    makeTauri();
    setPlatformOverride("android");
    plugin.isPermissionGranted.mockResolvedValue(false);
    plugin.requestPermission.mockResolvedValue("granted");

    await sendNotification("focus-complete", "body");

    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("sends without prompting when permission is already granted", async () => {
    makeTauri();
    setPlatformOverride("android");
    plugin.isPermissionGranted.mockResolvedValue(true);

    await sendNotification("focus-complete", "body");

    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).toHaveBeenCalledTimes(1);
  });
});
