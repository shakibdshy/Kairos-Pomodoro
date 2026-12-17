import { useEffect } from "react";
import { HashRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AchievementAnnouncementHost } from "@/components/achievements/achievement-announcement-host";
import { TimerMiniPlayer } from "@/components/layout/timer-mini-player";
import { useOnboardingStore } from "@/features/onboarding/use-onboarding-store";
import { AnalyticsPage } from "@/pages/analytics-page";
import { CalendarPage } from "@/pages/calendar-page";
import { JournalPage } from "@/pages/journal-page";
import { OnboardingPage } from "@/pages/onboarding-page";
import { SettingsPage } from "@/pages/settings-page";
import { TasksPage } from "@/pages/tasks-page";
import { TimerPage } from "@/pages/timer-page";

function OnboardingGuard() {
  const loaded = useOnboardingStore((s) => s.loaded);
  const complete = useOnboardingStore((s) => s.complete);
  const check = useOnboardingStore((s) => s.check);

  useEffect(() => {
    if (!loaded) check();
  }, [loaded, check]);

  if (!loaded) {
    return (
      <div className="flex items-center justify-center h-screen bg-sahara-bg">
        <div className="size-6 border-2 border-sahara-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (!complete) return <Navigate to="/onboarding" replace />;

  return (
    <>
      <Outlet />
      <TimerMiniPlayer />
      <AchievementAnnouncementHost />
    </>
  );
}

export function Router() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<OnboardingGuard />}>
          <Route path="/" element={<TimerPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/journal" element={<JournalPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
