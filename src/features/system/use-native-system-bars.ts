import { useEffect } from "react";
import {
  applySystemBarInsets,
  parseNativeInsetsObject,
  readNativeInsets,
} from "@/lib/native-shell";

/**
 * Sync Android system-bar insets to CSS variables, both from the cached value
 * at mount and from the native shell's push on rotation/inset changes.
 */
export function useNativeSystemBars(): void {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncFromNative = () => {
      const insets = readNativeInsets();
      if (insets) applySystemBarInsets(insets);
    };

    const onNativeInsets = (value: unknown) => {
      const insets = parseNativeInsetsObject(value);
      if (insets) applySystemBarInsets(insets);
    };

    syncFromNative();
    window.__kairosNativeInsets = onNativeInsets;
    window.addEventListener("resize", syncFromNative);
    window.addEventListener("orientationchange", syncFromNative);

    return () => {
      if (window.__kairosNativeInsets === onNativeInsets) {
        delete window.__kairosNativeInsets;
      }
      window.removeEventListener("resize", syncFromNative);
      window.removeEventListener("orientationchange", syncFromNative);
    };
  }, []);
}
