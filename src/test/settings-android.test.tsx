import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { domMax, LazyMotion } from "framer-motion";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsGeneralSection } from "@/components/settings/settings-general-section";
import { SettingsNotifications } from "@/components/settings/settings-notifications-section";
import { SettingsPrivacySection } from "@/components/settings/settings-privacy-section";
import { setDeadlineScheduler } from "@/features/timer/deadline-scheduler";
import {
  loadLiveTimerSnapshot,
  persistLiveTimerSnapshot,
} from "@/features/timer/live-timer-snapshot";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { WIPED_TABLES } from "@/lib/data-wipe";
import { addTask, getDb } from "@/lib/db";
import { setPlatformOverride } from "@/lib/platform";
import { SettingsPage } from "@/pages/settings-page";
import { installRealDb } from "@/test/helpers/real-db";

const backupMock = vi.hoisted(() => ({ exportBackup: vi.fn() }));
vi.mock("@/lib/backup", () => ({
  exportBackup: backupMock.exportBackup,
}));

function renderSettings() {
  return render(
    <LazyMotion features={domMax} strict>
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    </LazyMotion>,
  );
}

function makeTauri() {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
}

beforeEach(() => {
  vi.clearAllMocks();
  backupMock.exportBackup.mockResolvedValue({ ok: true, path: "/backup.json" });
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

afterEach(() => {
  cleanup();
  setPlatformOverride(null);
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe("Settings on Android", () => {
  it("hides desktop-only tabs and the Updates section", () => {
    makeTauri();
    setPlatformOverride("android");
    renderSettings();

    expect(screen.queryByRole("button", { name: "Hotkeys" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Backup & Restore" }),
    ).toBeNull();
    expect(
      screen.getAllByRole("button", { name: "Privacy & Data" }).length,
    ).toBeGreaterThan(0);
  });

  it("hides the Updates section in General even when an update context exists", () => {
    makeTauri();
    setPlatformOverride("android");
    render(
      <SettingsGeneralSection
        currentTheme="system"
        onThemeChange={vi.fn()}
        themePreset="sahara"
        onThemePresetChange={vi.fn()}
        timerStyle="solid"
        onTimerStyleChange={vi.fn()}
        settings={{ autoStartBreaks: false, autoUpdateCheck: true }}
        onToggle={vi.fn()}
      />,
    );

    expect(screen.queryByText("Updates")).toBeNull();
    expect(screen.queryByText("Check for Updates")).toBeNull();
  });

  it("shows Android privacy copy without the desktop update claim", () => {
    makeTauri();
    setPlatformOverride("android");
    render(
      <LazyMotion features={domMax} strict>
        <MemoryRouter>
          <SettingsPage />
        </MemoryRouter>
      </LazyMotion>,
    );

    fireEvent.click(
      screen.getAllByRole("button", { name: "Privacy & Data" })[0],
    );

    expect(screen.getByText(/no network requests/i)).toBeTruthy();
    expect(screen.getByText(/no update check/i)).toBeTruthy();
    expect(screen.queryByText(/optional update check/i)).toBeNull();
  });

  it("offers direct Clear All Data without an export-first button", () => {
    makeTauri();
    setPlatformOverride("android");
    render(<SettingsPrivacySection />);

    fireEvent.click(screen.getByRole("button", { name: "Clear All Data" }));

    expect(
      screen.getByRole("button", { name: "Delete Everything" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Export First/i })).toBeNull();
  });

  it("wipes the database directly on Android after confirmation", async () => {
    const teardown = await installRealDb();
    try {
      makeTauri();
      setPlatformOverride("android");
      await addTask("keep me", 1);
      render(<SettingsPrivacySection />);

      fireEvent.click(screen.getByRole("button", { name: "Clear All Data" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Delete Everything" }),
      );

      await waitFor(() =>
        expect(screen.getByText(/All data cleared successfully/i)).toBeTruthy(),
      );
      expect(backupMock.exportBackup).not.toHaveBeenCalled();
      const db = await getDb();
      for (const table of WIPED_TABLES) {
        const rows = await db.select(`SELECT * FROM ${table}`);
        expect(rows).toEqual([]);
      }
    } finally {
      teardown();
    }
  });

  it("stops the live timer and drains snapshots before wiping on Android", async () => {
    const teardown = await installRealDb();
    const cancelPhaseEnd = vi.fn().mockResolvedValue(undefined);
    setDeadlineScheduler({
      schedulePhaseEnd: vi.fn().mockResolvedValue(undefined),
      cancelPhaseEnd,
    });
    try {
      makeTauri();
      setPlatformOverride("android");
      await addTask("live task", 1);

      const now = Date.now();
      useTimerStore.setState({
        phase: "work",
        status: "running",
        secondsRemaining: 600,
        totalSeconds: 600,
        completedPomos: 0,
        currentSessionId: null,
        startedAt: now,
        overtimeSeconds: 0,
        deadlineAt: now + 600_000,
        overtimeAnchorAt: null,
        lastObservedAt: now,
      });
      // Leave a snapshot write queued as a running timer would.
      const pendingWrite = persistLiveTimerSnapshot({
        version: 1,
        sessionId: 999,
        phase: "work",
        status: "running",
        totalSeconds: 600,
        secondsRemaining: 600,
        deadlineAt: now + 600_000,
        startedAt: now,
        overtimeSeconds: 0,
        overtimeAnchorAt: null,
        activeTaskId: null,
        categoryId: null,
        customIntention: null,
        completedPomos: 0,
        savedAt: now,
      });

      render(<SettingsPrivacySection />);
      fireEvent.click(screen.getByRole("button", { name: "Clear All Data" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Delete Everything" }),
      );

      await waitFor(() =>
        expect(screen.getByText(/All data cleared successfully/i)).toBeTruthy(),
      );
      await pendingWrite;

      expect(useTimerStore.getState().status).toBe("idle");
      expect(useTimerStore.getState().deadlineAt).toBeNull();
      expect(cancelPhaseEnd).toHaveBeenCalled();
      expect(await loadLiveTimerSnapshot()).toBeNull();
      const db = await getDb();
      expect(await db.select("SELECT * FROM settings")).toEqual([]);
    } finally {
      setDeadlineScheduler(null);
      useTimerStore.setState({
        status: "idle",
        currentSessionId: null,
        startedAt: null,
        deadlineAt: null,
        overtimeSeconds: 0,
        overtimeAnchorAt: null,
        lastObservedAt: null,
        secondsRemaining: 1500,
        totalSeconds: 1500,
      });
      teardown();
    }
  });

  it("keeps desktop tabs and the backup-first clear flow", async () => {
    const teardown = await installRealDb();
    try {
      makeTauri();
      setPlatformOverride("desktop");
      await addTask("keep me", 1);
      render(<SettingsPrivacySection />);

      fireEvent.click(screen.getByRole("button", { name: "Clear All Data" }));
      expect(
        screen.getByRole("button", { name: /Export First, Then Clear/i }),
      ).toBeTruthy();

      fireEvent.click(
        screen.getByRole("button", { name: /Export First, Then Clear/i }),
      );

      await waitFor(() =>
        expect(screen.getByText(/All data cleared successfully/i)).toBeTruthy(),
      );
      expect(backupMock.exportBackup).toHaveBeenCalledTimes(1);
    } finally {
      teardown();
    }
  });
});

describe("Notifications settings on Android", () => {
  it("shows the off state with an enable-later action and no macOS paths", () => {
    makeTauri();
    setPlatformOverride("android");
    const requestPermission = vi.fn();
    render(
      <SettingsNotifications
        notifStatus={{ status: "denied", checking: false, error: null }}
        requestPermission={requestPermission}
        soundEnabled
        onSoundToggle={vi.fn()}
      />,
    );

    expect(screen.getByText(/Deadline alerts are off/i)).toBeTruthy();
    expect(screen.queryByText(/System Preferences/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Open Settings" })).toBeNull();

    const enable = screen.getByRole("button", { name: "Enable Notifications" });
    fireEvent.click(enable);
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it("shows the enabled state without the recovery copy", () => {
    makeTauri();
    setPlatformOverride("android");
    render(
      <SettingsNotifications
        notifStatus={{ status: "granted", checking: false, error: null }}
        requestPermission={vi.fn()}
        soundEnabled
        onSoundToggle={vi.fn()}
      />,
    );

    expect(screen.getByText(/Enabled/i)).toBeTruthy();
    expect(screen.queryByText(/Deadline alerts are off/i)).toBeNull();
  });
});

describe("Privacy policy link on Android", () => {
  it("links the hosted policy via the opener fallback", async () => {
    makeTauri();
    setPlatformOverride("android");
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<SettingsPrivacySection />);

    fireEvent.click(
      screen.getByRole("button", { name: "Read the Privacy Policy" }),
    );

    await waitFor(() =>
      expect(openSpy).toHaveBeenCalledWith(
        "https://shakibdshy.github.io/Kairos-Pomodoro/privacy",
        "_blank",
        "noopener",
      ),
    );
    openSpy.mockRestore();
  });

  it("does not offer the hosted-policy link on desktop", () => {
    makeTauri();
    setPlatformOverride("desktop");
    render(<SettingsPrivacySection />);

    expect(
      screen.queryByRole("button", { name: "Read the Privacy Policy" }),
    ).toBeNull();
  });

  it("offers the wallpaper-colors fallback toggle on Android 12+", () => {
    const onDynamicColorChange = vi.fn();
    render(
      <SettingsGeneralSection
        currentTheme="system"
        onThemeChange={vi.fn()}
        themePreset="sahara"
        onThemePresetChange={vi.fn()}
        dynamicColor
        dynamicColorAvailable
        onDynamicColorChange={onDynamicColorChange}
        timerStyle="solid"
        onTimerStyleChange={vi.fn()}
        settings={{ autoStartBreaks: false, autoUpdateCheck: true }}
        onToggle={vi.fn()}
      />,
    );
    const toggle = screen
      .getByText("Use wallpaper colors")
      .parentElement?.querySelector('[role="switch"]');
    expect(toggle).not.toBeNull();
    if (toggle) fireEvent.click(toggle);
    expect(onDynamicColorChange).toHaveBeenCalledWith(false);
  });

  it("switching to a fixed color preset disables wallpaper colors", () => {
    const onThemePresetChange = vi.fn();
    const onDynamicColorChange = vi.fn();
    render(
      <SettingsGeneralSection
        currentTheme="system"
        onThemeChange={vi.fn()}
        themePreset="sahara"
        onThemePresetChange={onThemePresetChange}
        dynamicColor
        dynamicColorAvailable
        onDynamicColorChange={onDynamicColorChange}
        timerStyle="solid"
        onTimerStyleChange={vi.fn()}
        settings={{ autoStartBreaks: false, autoUpdateCheck: true }}
        onToggle={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /forest/i }));
    expect(onDynamicColorChange).toHaveBeenCalledWith(false);
    expect(onThemePresetChange).toHaveBeenCalledWith("forest");
  });
});
