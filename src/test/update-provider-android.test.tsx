import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  UpdateProvider,
  useUpdate,
} from "@/components/providers/update-provider";
import { setPlatformOverride } from "@/lib/platform";

const updaterCheck = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/plugin-updater", () => ({ check: updaterCheck }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));

function Probe() {
  const update = useUpdate();
  return <div>{update ? "update-provider" : "no-update-provider"}</div>;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setPlatformOverride(null);
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe("UpdateProvider platform gating", () => {
  it("does not mount the provider or check for updates on Android", async () => {
    setPlatformOverride("android");
    render(
      <UpdateProvider>
        <Probe />
      </UpdateProvider>,
    );
    expect(screen.getByText("no-update-provider")).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(updaterCheck).not.toHaveBeenCalled();
  });

  it("provides update context on desktop", async () => {
    setPlatformOverride("desktop");
    updaterCheck.mockResolvedValue(null);
    render(
      <UpdateProvider>
        <Probe />
      </UpdateProvider>,
    );
    expect(screen.getByText("update-provider")).toBeTruthy();
  });
});
