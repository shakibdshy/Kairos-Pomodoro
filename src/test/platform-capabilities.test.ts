import { afterEach, describe, expect, it } from "vitest";
import {
  detectPlatform,
  getPlatformCapabilities,
  setPlatformOverride,
} from "@/lib/platform";

afterEach(() => {
  setPlatformOverride(null);
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe("platform capabilities", () => {
  it("treats a plain browser as web with desktop-like feature UI", () => {
    const caps = getPlatformCapabilities();
    expect(detectPlatform()).toBe("web");
    expect(caps.isAndroid).toBe(false);
    expect(caps.usesDeadlineTimer).toBe(false);
    expect(caps.hasGlobalHotkeys).toBe(true);
    expect(caps.hasFileBackup).toBe(true);
    expect(caps.hasTray).toBe(false);
  });

  it("reports the desktop shell inside Tauri", () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    const caps = getPlatformCapabilities();
    expect(detectPlatform()).toBe("desktop");
    expect(caps.hasTray).toBe(true);
    expect(caps.hasGlobalHotkeys).toBe(true);
    expect(caps.hasUpdater).toBe(true);
    expect(caps.hasFileBackup).toBe(true);
    expect(caps.usesDeadlineTimer).toBe(false);
  });

  it("turns off desktop-only capabilities on Android and enables the deadline timer", () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    setPlatformOverride("android");
    const caps = getPlatformCapabilities();
    expect(caps.platform).toBe("android");
    expect(caps.isAndroid).toBe(true);
    expect(caps.hasTray).toBe(false);
    expect(caps.hasGlobalHotkeys).toBe(false);
    expect(caps.hasUpdater).toBe(false);
    expect(caps.hasFileBackup).toBe(false);
    expect(caps.usesDeadlineTimer).toBe(true);
  });
});
