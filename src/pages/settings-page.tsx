import {
  Bell,
  BookOpen,
  DatabaseBackup,
  HelpCircle,
  Keyboard,
  Monitor,
  Shield,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { SettingsBackupSection } from "@/components/settings/settings-backup-section";
import { SettingsFocusSection } from "@/components/settings/settings-focus-section";
import { SettingsGeneralSection } from "@/components/settings/settings-general-section";
import { SettingsHotkeysSection } from "@/components/settings/settings-hotkeys-section";
import { SettingsMobileTabs } from "@/components/settings/settings-mobile-tabs";
import { SettingsNotifications } from "@/components/settings/settings-notifications-section";
import { SettingsPrivacySection } from "@/components/settings/settings-privacy-section";
import type { SidebarTab } from "@/components/settings/settings-sidebar";
import { SettingsSidebar } from "@/components/settings/settings-sidebar";
import { MainLayout } from "@/components/template/main-layout";
import { Button } from "@/components/ui/button";
import { useNotificationStore } from "@/features/notifications/use-notification-store";
import { useSettingsStore } from "@/features/settings/use-settings-store";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { readDynamicColors } from "@/lib/native-shell";
import { getPlatformCapabilities } from "@/lib/platform";

const TABS: SidebarTab[] = [
  { id: "general", label: "General", icon: Monitor },
  { id: "focus", label: "Focus Rhythm", icon: Zap },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "hotkeys", label: "Hotkeys", icon: Keyboard },
  { id: "backup", label: "Backup & Restore", icon: DatabaseBackup },
  { id: "privacy", label: "Privacy & Data", icon: Shield },
];

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState("general");
  const navigate = useNavigate();
  const capabilities = getPlatformCapabilities();
  const dynamicColorAvailable =
    capabilities.isAndroid && readDynamicColors() !== null;
  const tabs = TABS.filter(
    (tab) =>
      (tab.id !== "hotkeys" || capabilities.hasGlobalHotkeys) &&
      (tab.id !== "backup" || capabilities.hasFileBackup),
  );

  const settings = useSettingsStore((s) => s.settings);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  const notifStatus = useNotificationStore((s) => s.status);
  const notifChecking = useNotificationStore((s) => s.checking);
  const notifError = useNotificationStore((s) => s.error);
  const requestNotifPermission = useNotificationStore(
    (s) => s.requestPermission,
  );
  const armCurrentDeadline = useTimerStore((s) => s.armCurrentDeadline);

  return (
    <MainLayout>
      <div className="px-4 sm:px-6 md:px-8 lg:px-12 xl:px-16 py-8 md:py-12 max-w-6xl xl:max-w-7xl mx-auto h-full flex flex-col">
        <header className="mb-8 md:mb-12 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-sahara-text-muted uppercase tracking-widest mb-1">
              Configuration
            </p>
            <h1 className="font-serif text-2xl md:text-4xl text-sahara-text">
              App Settings
            </h1>
          </div>
          {/* Journal and Help are secondary destinations on phones; the
              bottom nav keeps five primary tabs. Visibility across md+ and
              compact landscape is owned by .kairos-settings-header-actions
              in styles.css (the sidebar is hidden in landscape too). */}
          <div className="kairos-settings-header-actions items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="icon"
              intent="default"
              shape="rounded-full"
              onClick={() => navigate("/journal")}
              title="Journal"
              aria-label="Journal"
              className="shrink-0"
            >
              <BookOpen className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              intent="default"
              shape="rounded-full"
              onClick={() => navigate("/onboarding")}
              title="Help"
              aria-label="Help"
              className="shrink-0"
            >
              <HelpCircle className="size-4" />
            </Button>
          </div>
        </header>

        <SettingsMobileTabs
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />

        <div className="flex-1 flex gap-6 lg:gap-8 min-h-0">
          <SettingsSidebar
            tabs={tabs}
            activeTab={activeTab}
            onTabChange={setActiveTab}
          />

          <section
            aria-label="Settings content"
            className="flex-1 bg-sahara-surface border border-sahara-border/20 rounded-2xl md:rounded-3xl p-5 md:p-8 lg:p-10 overflow-y-auto shadow-sm shadow-sahara-primary/5"
          >
            <div className="max-w-2xl lg:max-w-3xl xl:max-w-4xl space-y-8 md:space-y-10">
              {activeTab === "general" && (
                <SettingsGeneralSection
                  currentTheme={settings.theme}
                  onThemeChange={(t) => updateSetting("theme", t)}
                  themePreset={settings.themePreset}
                  onThemePresetChange={(preset) =>
                    updateSetting("themePreset", preset)
                  }
                  dynamicColor={settings.dynamicColor}
                  dynamicColorAvailable={dynamicColorAvailable}
                  onDynamicColorChange={(value) =>
                    updateSetting("dynamicColor", value)
                  }
                  timerStyle={settings.timerStyle}
                  onTimerStyleChange={(s) => updateSetting("timerStyle", s)}
                  settings={{
                    autoStartBreaks: settings.autoStartBreaks,
                    autoUpdateCheck: settings.autoUpdateCheck,
                  }}
                  onToggle={(key, value) => updateSetting(key, value)}
                />
              )}

              {activeTab === "focus" && <SettingsFocusSection />}

              {activeTab === "notifications" && (
                <SettingsNotifications
                  notifStatus={{
                    status: notifStatus,
                    checking: notifChecking,
                    error: notifError,
                  }}
                  requestPermission={async () => {
                    await requestNotifPermission();
                    // Permission may have just been granted from Settings: arm
                    // the running phase's deadline that scheduling skipped.
                    armCurrentDeadline();
                  }}
                  soundEnabled={settings.soundEnabled}
                  onSoundToggle={(v: boolean) =>
                    updateSetting("soundEnabled", v)
                  }
                />
              )}

              {activeTab === "hotkeys" && <SettingsHotkeysSection />}

              {activeTab === "backup" && <SettingsBackupSection />}

              {activeTab === "privacy" && <SettingsPrivacySection />}
            </div>
          </section>
        </div>
      </div>
    </MainLayout>
  );
}
