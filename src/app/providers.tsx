import { domMax, LazyMotion, MotionConfig } from "framer-motion";
import { type ReactNode, useEffect, useState } from "react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { UpdateProvider } from "@/components/providers/update-provider";
import { useNotificationStore } from "@/features/notifications/use-notification-store";
import { useSettingsStore } from "@/features/settings/use-settings-store";
import { useHotkeys } from "@/features/system/use-hotkeys";
import { useNativeSystemBars } from "@/features/system/use-native-system-bars";
import { useNativeUI } from "@/features/system/use-native-ui";
import { useTimerNotification } from "@/features/system/use-timer-notification";
import { useTaskStore } from "@/features/tasks/use-task-store";
import {
  type LiveTimerSnapshot,
  loadLiveTimerSnapshot,
} from "@/features/timer/live-timer-snapshot";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { initDb, reconcileStaleSessions } from "@/lib/db";
import { getPlatformCapabilities } from "@/lib/platform";

interface ProvidersProps {
  children: ReactNode;
}

function useDbInit() {
  const [state, setState] = useState<{
    loading: boolean;
    error: string | null;
  }>({
    loading: true,
    error: null,
  });

  const loadSettings = useSettingsStore((s) => s.loadSettings);
  const loadTasks = useTaskStore((s) => s.loadTasks);
  const checkNotificationPermission = useNotificationStore(
    (s) => s.checkPermission,
  );
  const loadNotificationPromptChoice = useNotificationStore(
    (s) => s.loadPromptChoice,
  );

  useEffect(() => {
    initDb()
      .then(async () => {
        await Promise.all([
          loadSettings(),
          loadTasks(),
          checkNotificationPermission(),
          loadNotificationPromptChoice(),
        ]);
        const { settings } = useSettingsStore.getState();
        useTimerStore
          .getState()
          .setDurations(
            settings.workDuration,
            settings.shortBreakDuration,
            settings.longBreakDuration,
          );

        // Restore a live timer persisted before an Android process death.
        // This must happen before the stale-row sweep: the snapshot is what
        // distinguishes an intentionally running session (finish it exactly
        // once, or resume it) from an unclean-exit row the sweep should drop.
        let keepSessionId: number | null = null;
        if (getPlatformCapabilities().usesDeadlineTimer) {
          let snapshot: LiveTimerSnapshot | null = null;
          try {
            snapshot = await loadLiveTimerSnapshot();
          } catch (err) {
            // A failed read is not "no snapshot": sweeping now would delete
            // the session row the snapshot still owns, and allowing a new
            // start would overwrite the pending recovery state. Propagate to
            // the Retry screen so the user can retry instead.
            console.warn("[Providers] Failed to read live timer:", err);
            throw err;
          }
          if (snapshot) {
            keepSessionId = snapshot.sessionId;
            // Deliberately not caught: a failed finalization must reach the
            // Retry screen while the snapshot and row stay pending, rather
            // than letting the user start a new session that replaces them.
            await useTimerStore.getState().restoreLiveTimer(snapshot);
          }
        }

        // A session row left open by an unclean exit has no recoverable focused
        // time, so drop it instead of letting it count as a started session.
        const swept = await reconcileStaleSessions(keepSessionId).catch(
          (err) => {
            console.warn(
              "[Providers] Failed to reconcile stale sessions:",
              err,
            );
            return 0;
          },
        );
        if (swept > 0) {
          console.warn(`[Providers] Reconciled ${swept} stale session row(s).`);
        }
        setState({ loading: false, error: null });
      })
      .catch((err) => {
        console.error("[Providers] Failed to initialize database:", err);
        setState({ loading: false, error: String(err) });
      });
  }, [
    loadSettings,
    loadTasks,
    checkNotificationPermission,
    loadNotificationPromptChoice,
  ]);

  return state;
}

export function Providers({ children }: ProvidersProps) {
  const { loading, error } = useDbInit();
  useNativeSystemBars();
  useTimerNotification();
  useNativeUI();
  useHotkeys();

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-sahara-bg">
        <div className="flex flex-col items-center gap-4">
          <div className="size-8 border-2 border-sahara-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sahara-text-muted text-xs tracking-widest uppercase font-bold">
            Loading…
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-screen bg-sahara-bg">
        <div className="flex flex-col items-center gap-4 max-w-md text-center">
          <p className="text-sahara-danger text-sm">
            Failed to initialize database.
          </p>
          <p className="text-sahara-text-muted text-sm">{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-sahara-primary text-sahara-on-primary rounded-xl text-xs font-bold tracking-widest uppercase cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const capabilities = getPlatformCapabilities();

  return (
    // LazyMotion + strict powers every m component in the app (sidebar, layout,
    // timer controls, focus stage). Without it those components render as
    // static elements and Focus Mode's layout changes silently never applied.
    // strict keeps anyone from reaching for the heavier motion components.
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          {capabilities.hasUpdater ? (
            <UpdateProvider>{children}</UpdateProvider>
          ) : (
            children
          )}
        </ThemeProvider>
      </MotionConfig>
    </LazyMotion>
  );
}
