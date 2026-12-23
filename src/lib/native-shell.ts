import { parseDynamicColors } from "@/lib/dynamic-color";

/**
 * Bridge to the Android shell (`MainActivity.kt`). Absent on desktop and in
 * the browser, so every helper is a no-op when `window.KairosNative` is not
 * installed.
 */

export interface SystemBarInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface KairosNativeBridge {
  setTheme(isDark: boolean): void;
  getInsets(): string;
  getDynamicColors?(): string;
}

declare global {
  interface Window {
    KairosNative?: KairosNativeBridge;
    /**
     * Called by the Android shell whenever the system-bar insets change.
     * Installed by the native-system-bars hook.
     */
    __kairosNativeInsets?: (insets: unknown) => void;
  }
}

const INSET_SIDES = ["top", "right", "bottom", "left"] as const;

function readInset(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

function parseInsetsRecord(value: unknown): SystemBarInsets | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const parsed: Partial<SystemBarInsets> = {};
  for (const side of INSET_SIDES) {
    const inset = readInset(record[side]);
    if (inset === null) return null;
    parsed[side] = inset;
  }
  return parsed as SystemBarInsets;
}

export function parseNativeInsetsJson(
  raw: string | null | undefined,
): SystemBarInsets | null {
  if (!raw) return null;
  try {
    return parseInsetsRecord(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function parseNativeInsetsObject(
  value: unknown,
): SystemBarInsets | null {
  return parseInsetsRecord(value);
}

/**
 * Publish the Android system-bar insets as CSS custom properties. The CSS
 * variable `--kairos-safe-area-*` takes the larger of these and `env()`, so
 * WebViews that already expose `systemBars()` through `env()` stay correct.
 */
export function applySystemBarInsets(insets: SystemBarInsets | null): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  for (const side of INSET_SIDES) {
    const property = `--kairos-inset-${side}`;
    if (insets) {
      root.style.setProperty(property, `${insets[side]}px`);
    } else {
      root.style.removeProperty(property);
    }
  }
}

export function readNativeInsets(): SystemBarInsets | null {
  if (typeof window === "undefined") return null;
  try {
    return parseNativeInsetsJson(window.KairosNative?.getInsets());
  } catch {
    return null;
  }
}

/** Keep Android's status/navigation bar icon contrast in sync with the UI. */
export function syncNativeTheme(isDark: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.KairosNative?.setTheme(isDark);
  } catch {
    // A stale WebView/bridge must never break theme switching.
  }
}

/** Read the Android 12+ Material You palette from the native shell. */
export function readDynamicColors() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.KairosNative?.getDynamicColors?.();
    return raw ? parseDynamicColors(raw) : null;
  } catch {
    return null;
  }
}
