import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHotkeys } from "@/features/system/use-hotkeys";
import { useNativeUI } from "@/features/system/use-native-ui";
import { setPlatformOverride } from "@/lib/platform";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn().mockResolvedValue(null),
  listen: vi.fn().mockResolvedValue(() => {}),
  invokeHotkey: vi.fn().mockResolvedValue(undefined),
  invokeUnregisterHotkey: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen: mocks.listen }));
vi.mock("@/lib/tauri", () => ({
  isTauri: () => true,
  invokeHotkey: mocks.invokeHotkey,
  invokeUnregisterHotkey: mocks.invokeUnregisterHotkey,
}));

function SystemHooksHarness() {
  useHotkeys();
  useNativeUI();
  return null;
}

beforeEach(() => {
  vi.clearAllMocks();
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
});

afterEach(() => {
  cleanup();
  setPlatformOverride(null);
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe("desktop native hooks on Android", () => {
  it("makes no tray/menubar or global-hotkey calls", async () => {
    setPlatformOverride("android");
    render(<SystemHooksHarness />);
    await waitFor(() => expect(mocks.invokeHotkey).not.toHaveBeenCalled());
    expect(mocks.listen).not.toHaveBeenCalled();
    expect(mocks.invokeHotkey).not.toHaveBeenCalled();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("still registers the global hotkey and menubar on desktop", async () => {
    setPlatformOverride("desktop");
    render(<SystemHooksHarness />);
    await waitFor(() => expect(mocks.invokeHotkey).toHaveBeenCalled());
    expect(mocks.listen).toHaveBeenCalledWith(
      "hotkey:toggle-timer",
      expect.any(Function),
    );
    expect(mocks.invoke).toHaveBeenCalledWith("menubar_hide");
  });
});
