import { type ReactNode, useEffect } from "react";
import type {
  ThemeMode,
  ThemePreset,
} from "@/features/settings/settings-types";
import { useSettingsStore } from "@/features/settings/use-settings-store";
import {
  applyDynamicTheme,
  buildDynamicTokens,
  clearDynamicTheme,
} from "@/lib/dynamic-color";
import { readDynamicColors, syncNativeTheme } from "@/lib/native-shell";

interface ThemeProviderProps {
  children: ReactNode;
}

function getSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyTheme(
  mode: ThemeMode,
  preset: ThemePreset,
  dynamicColor: boolean,
): void {
  const root = document.documentElement;
  const resolved = mode === "system" ? getSystemTheme() : mode;

  if (resolved === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }

  // Color palette. Sahara is the :root default; setting the attribute to
  // "sahara" explicitly is harmless and keeps the data-model uniform.
  root.dataset.theme = preset;

  // Android 12+ uses the wallpaper-derived Material You palette by default;
  // turning the setting off falls back to the selected brand preset.
  const palette = dynamicColor ? readDynamicColors() : null;
  if (palette) {
    applyDynamicTheme(root, buildDynamicTokens(palette, resolved === "dark"));
  } else {
    clearDynamicTheme(root);
  }

  // Android's enableEdgeToEdge() picks system-bar icon contrast from the OS
  // night mode, not from the app's theme. Tell the native shell what is
  // actually rendered so dark apps keep light icons even on a light OS.
  syncNativeTheme(resolved === "dark");
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const settings = useSettingsStore((s) => s.settings);
  const loaded = useSettingsStore((s) => s.loaded);

  useEffect(() => {
    if (!loaded) return;

    const dynamicColor = settings.dynamicColor !== false;
    applyTheme(settings.theme, settings.themePreset, dynamicColor);

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => {
      if (settings.theme === "system") {
        applyTheme("system", settings.themePreset, dynamicColor);
      }
    };

    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [loaded, settings.theme, settings.themePreset, settings.dynamicColor]);

  return <>{children}</>;
}
