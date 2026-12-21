import { isTauri } from "@/lib/tauri";

export type AppPlatform = "android" | "desktop" | "web";

export interface PlatformCapabilities {
  platform: AppPlatform;
  isTauriRuntime: boolean;
  isAndroid: boolean;
  hasTray: boolean;
  hasGlobalHotkeys: boolean;
  hasUpdater: boolean;
  hasFileBackup: boolean;
  usesDeadlineTimer: boolean;
}

const PLATFORM_OVERRIDE_KEY = "__KAIROS_PLATFORM__";

function isAppPlatform(value: unknown): value is AppPlatform {
  return value === "android" || value === "desktop" || value === "web";
}

/**
 * Test/e2e seam: force the platform the UI believes it is running on.
 * Pass null to clear the override. Production code never calls this.
 */
export function setPlatformOverride(platform: AppPlatform | null): void {
  if (typeof window === "undefined") return;
  const holder = window as unknown as Record<string, unknown>;
  if (platform === null) {
    delete holder[PLATFORM_OVERRIDE_KEY];
  } else {
    holder[PLATFORM_OVERRIDE_KEY] = platform;
  }
}

export function detectPlatform(): AppPlatform {
  if (typeof window !== "undefined") {
    const override = (window as unknown as Record<string, unknown>)[
      PLATFORM_OVERRIDE_KEY
    ];
    if (isAppPlatform(override)) return override;
    if (/Android/i.test(window.navigator?.userAgent ?? "")) return "android";
  }
  return isTauri() ? "desktop" : "web";
}

/**
 * The single source of truth for platform-conditional behavior. Web/dev is
 * treated as desktop-like for feature visibility, while native-only calls are
 * still guarded by `isTauriRuntime`.
 */
export function getPlatformCapabilities(
  platform: AppPlatform = detectPlatform(),
): PlatformCapabilities {
  const isAndroid = platform === "android";
  return {
    platform,
    // Runtime detection is independent of OS detection and test overrides: a
    // browser on Android is still not the Tauri runtime, and the field is the
    // guard for native-only calls.
    isTauriRuntime: isTauri(),
    isAndroid,
    hasTray: platform === "desktop",
    hasGlobalHotkeys: !isAndroid,
    hasUpdater: !isAndroid,
    hasFileBackup: !isAndroid,
    usesDeadlineTimer: isAndroid,
  };
}
