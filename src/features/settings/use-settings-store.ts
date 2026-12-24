import { create } from "zustand";
import type { Settings } from "@/features/settings/settings-types";
import {
  DEFAULT_LONG_BREAK_SEC,
  DEFAULT_SHORT_BREAK_SEC,
  DEFAULT_WORK_SEC,
  HOTKEY_DEFAULT,
  POMOS_BEFORE_LONG_BREAK,
} from "@/lib/constants";
import { getSetting, setSetting } from "@/lib/db";

const DEFAULTS: Settings = {
  workDuration: DEFAULT_WORK_SEC,
  shortBreakDuration: DEFAULT_SHORT_BREAK_SEC,
  longBreakDuration: DEFAULT_LONG_BREAK_SEC,
  pomosBeforeLongBreak: POMOS_BEFORE_LONG_BREAK,
  autoStartBreaks: false,
  hotkey: HOTKEY_DEFAULT,
  soundEnabled: true,
  autoUpdateCheck: true,
  theme: "system",
  themePreset: "sahara",
  dynamicColor: true,
  timerStyle: "solid",
};

async function loadSetting<K extends keyof Settings>(
  key: K,
): Promise<Settings[K]> {
  const raw = await getSetting(key);
  if (raw === null) return DEFAULTS[key];
  if (typeof DEFAULTS[key] === "boolean")
    return (raw === "true") as Settings[K];
  if (typeof DEFAULTS[key] === "number") return Number(raw) as Settings[K];
  return raw as Settings[K];
}

interface SettingsStore {
  settings: Settings;
  loaded: boolean;
  error: string | null;
  loadSettings: () => Promise<void>;
  updateSetting: <K extends keyof Settings>(
    key: K,
    value: Settings[K],
  ) => Promise<void>;
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  settings: DEFAULTS,
  loaded: false,
  error: null,

  loadSettings: async () => {
    try {
      const keys = Object.keys(DEFAULTS) as (keyof Settings)[];
      const entries = await Promise.all(
        keys.map(async (key) => [key, await loadSetting(key)] as const),
      );
      const loaded = Object.fromEntries(entries) as unknown as Settings;
      set({ settings: loaded, loaded: true, error: null });
    } catch (err) {
      console.error("[SettingsStore] Failed to load settings:", err);
      set({ loaded: true, error: String(err) });
    }
  },

  updateSetting: async <K extends keyof Settings>(
    key: K,
    value: Settings[K],
  ) => {
    try {
      await setSetting(key, String(value));
      set((state) => ({
        settings: { ...state.settings, [key]: value },
        error: null,
      }));
    } catch (err) {
      console.error("[SettingsStore] Failed to update setting:", err);
      set({ error: String(err) });
    }
  },
}));
