import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/components/providers/theme-provider";
import type { ThemeMode } from "@/features/settings/settings-types";
import { useSettingsStore } from "@/features/settings/use-settings-store";
import { useNativeSystemBars } from "@/features/system/use-native-system-bars";
import {
  DEFAULT_LONG_BREAK_SEC,
  DEFAULT_SHORT_BREAK_SEC,
  DEFAULT_WORK_SEC,
  HOTKEY_DEFAULT,
  POMOS_BEFORE_LONG_BREAK,
} from "@/lib/constants";
import {
  applySystemBarInsets,
  parseNativeInsetsJson,
  parseNativeInsetsObject,
  readNativeInsets,
  syncNativeTheme,
} from "@/lib/native-shell";

const BASE_SETTINGS = {
  workDuration: DEFAULT_WORK_SEC,
  shortBreakDuration: DEFAULT_SHORT_BREAK_SEC,
  longBreakDuration: DEFAULT_LONG_BREAK_SEC,
  pomosBeforeLongBreak: POMOS_BEFORE_LONG_BREAK,
  autoStartBreaks: false,
  hotkey: HOTKEY_DEFAULT,
  soundEnabled: true,
  autoUpdateCheck: true,
  theme: "system" as ThemeMode,
  themePreset: "sahara" as const,
  dynamicColor: true,
  timerStyle: "solid" as const,
};

const makeBridge = (
  overrides?: Partial<{
    setTheme: (dark: boolean) => void;
    getInsets: () => string;
    getDynamicColors: () => string;
  }>,
) => ({
  setTheme: vi.fn(),
  getInsets: vi.fn(() => '{"top":0,"right":0,"bottom":24,"left":0}'),
  ...overrides,
});

const DYNAMIC_PALETTE = {
  available: true,
  accent100: "#D9E2FF",
  accent200: "#B0C6FF",
  accent300: "#94AAE4",
  accent700: "#2F4578",
  neutral50: "#F1F0F7",
  neutral100: "#E2E2E9",
  neutral200: "#C6C6CD",
  neutral300: "#ABABB1",
  neutral700: "#45464C",
  neutral800: "#2F3036",
  neutral900: "#1A1B20",
};

function mockSystemDark(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSystemDark(false);
  applySystemBarInsets(null);
  useSettingsStore.setState({
    settings: BASE_SETTINGS,
    loaded: false,
    error: null,
  });
});

afterEach(() => {
  cleanup();
  delete window.KairosNative;
  delete window.__kairosNativeInsets;
  applySystemBarInsets(null);
});

describe("native shell insets bridge", () => {
  it("parses valid inset JSON and rejects malformed or negative values", () => {
    expect(
      parseNativeInsetsJson('{"top":52,"right":0,"bottom":24,"left":0}'),
    ).toEqual({ top: 52, right: 0, bottom: 24, left: 0 });
    expect(parseNativeInsetsJson("not-json")).toBeNull();
    expect(parseNativeInsetsJson(null)).toBeNull();
    expect(
      parseNativeInsetsJson('{"top":52,"right":0,"bottom":-1,"left":0}'),
    ).toBeNull();
    expect(parseNativeInsetsObject({ top: 1, right: 2, bottom: 3 })).toBeNull();
  });

  it("writes inset CSS variables and removes them when cleared", () => {
    applySystemBarInsets({ top: 52, right: 4, bottom: 24, left: 2 });
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--kairos-inset-top")).toBe("52px");
    expect(root.style.getPropertyValue("--kairos-inset-right")).toBe("4px");
    expect(root.style.getPropertyValue("--kairos-inset-bottom")).toBe("24px");
    expect(root.style.getPropertyValue("--kairos-inset-left")).toBe("2px");

    applySystemBarInsets(null);
    expect(root.style.getPropertyValue("--kairos-inset-bottom")).toBe("");
  });

  it("reads cached insets from the Android bridge", () => {
    window.KairosNative = makeBridge();
    expect(readNativeInsets()).toEqual({
      top: 0,
      right: 0,
      bottom: 24,
      left: 0,
    });
  });

  it("syncs theme to the bridge and tolerates a throwing bridge", () => {
    const bridge = makeBridge();
    window.KairosNative = bridge;
    syncNativeTheme(true);
    expect(bridge.setTheme).toHaveBeenCalledWith(true);

    window.KairosNative = makeBridge({
      setTheme: () => {
        throw new Error("bridge gone");
      },
    });
    expect(() => syncNativeTheme(false)).not.toThrow();
  });
});

function InsetsHarness() {
  useNativeSystemBars();
  return null;
}

describe("useNativeSystemBars", () => {
  it("applies the cached inset on mount, accepts pushes, and re-reads on resize", () => {
    let current = '{"top":52,"right":0,"bottom":24,"left":0}';
    const bridge = makeBridge({
      getInsets: vi.fn(() => current),
    });
    window.KairosNative = bridge;

    const { unmount } = render(<InsetsHarness />);
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--kairos-inset-top")).toBe("52px");
    expect(root.style.getPropertyValue("--kairos-inset-bottom")).toBe("24px");

    act(() => {
      window.__kairosNativeInsets?.({ top: 30, right: 0, bottom: 48, left: 0 });
    });
    expect(root.style.getPropertyValue("--kairos-inset-bottom")).toBe("48px");

    // Invalid pushes are ignored instead of zeroing out real insets.
    act(() => {
      window.__kairosNativeInsets?.({ top: "bad" });
    });
    expect(root.style.getPropertyValue("--kairos-inset-bottom")).toBe("48px");

    current = '{"top":52,"right":0,"bottom":0,"left":0}';
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(root.style.getPropertyValue("--kairos-inset-bottom")).toBe("0px");

    unmount();
    expect(window.__kairosNativeInsets).toBeUndefined();
  });
});

describe("ThemeProvider native system-bar appearance", () => {
  it("reports dark and light app themes to Android regardless of system mode", () => {
    const bridge = makeBridge();
    window.KairosNative = bridge;
    mockSystemDark(false); // OS is light
    useSettingsStore.setState({
      settings: { ...BASE_SETTINGS, theme: "dark" },
      loaded: true,
    });

    render(
      <ThemeProvider>
        <div />
      </ThemeProvider>,
    );
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(bridge.setTheme).toHaveBeenLastCalledWith(true);

    act(() => {
      useSettingsStore.setState({
        settings: { ...BASE_SETTINGS, theme: "light" },
      });
    });
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(bridge.setTheme).toHaveBeenLastCalledWith(false);
  });

  it("reports the resolved system theme when settings use system mode", () => {
    const bridge = makeBridge();
    window.KairosNative = bridge;
    mockSystemDark(true);
    useSettingsStore.setState({
      settings: { ...BASE_SETTINGS, theme: "system" },
      loaded: true,
    });

    render(
      <ThemeProvider>
        <div />
      </ThemeProvider>,
    );
    expect(bridge.setTheme).toHaveBeenLastCalledWith(true);
  });

  it("applies a Material You palette and clears it when disabled", () => {
    window.KairosNative = makeBridge({
      getDynamicColors: () => JSON.stringify(DYNAMIC_PALETTE),
    });
    mockSystemDark(false);
    useSettingsStore.setState({
      settings: { ...BASE_SETTINGS, theme: "light", dynamicColor: true },
      loaded: true,
    });

    const { unmount } = render(
      <ThemeProvider>
        <div />
      </ThemeProvider>,
    );
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--c-primary")).not.toBe("");
    expect(root.style.getPropertyValue("--c-bg")).toBe("#F1F0F7");

    act(() => {
      useSettingsStore.setState({
        settings: {
          ...BASE_SETTINGS,
          theme: "light",
          dynamicColor: false,
        },
      });
    });
    expect(root.style.getPropertyValue("--c-primary")).toBe("");
    expect(root.style.getPropertyValue("--c-bg")).toBe("");
    unmount();
  });
});
