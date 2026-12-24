import { useEffect } from "react";
import { useNotificationStore } from "@/features/notifications/use-notification-store";
import { useTaskStore } from "@/features/tasks/use-task-store";
import type { TimerPhase } from "@/features/timer/timer-types";
import { useTimerStore } from "@/features/timer/use-timer-store";
import {
  notifyNativeTimerNotificationReady,
  syncTimerNotification,
  type TimerNotificationPayload,
} from "@/lib/native-shell";

function phaseLabelFor(phase: TimerPhase): string {
  if (phase === "work") return "Focus";
  if (phase === "short_break") return "Short Break";
  return "Long Break";
}

/**
 * Keep the Android ongoing notification in sync with the timer: live system
 * chronometer while running, static remaining time while paused, and counted
 * overtime at completion. Native Pause/Resume actions call back into the store.
 */
export function useTimerNotification(): void {
  const status = useTimerStore((s) => s.status);
  const phase = useTimerStore((s) => s.phase);
  const deadlineAt = useTimerStore((s) => s.deadlineAt);
  const overtimeAnchorAt = useTimerStore((s) => s.overtimeAnchorAt);
  const pausedRemaining = useTimerStore((s) =>
    s.status === "paused" ? s.secondsRemaining : null,
  );
  const activeTaskId = useTimerStore((s) => s.activeTaskId);
  const customIntention = useTimerStore((s) => s.customIntention);
  const selectedCategoryName = useTimerStore(
    (s) => s.selectedCategory?.name ?? null,
  );
  const activeTaskName = useTaskStore(
    (s) => s.tasks.find((task) => task.id === activeTaskId)?.name ?? null,
  );
  const notificationStatus = useNotificationStore((s) => s.status);

  useEffect(() => {
    const handler = (event: unknown) => {
      if (typeof event !== "object" || event === null) return;
      const action = (event as { action?: unknown }).action;
      if (action === "pause") {
        useTimerStore.getState().pause();
      } else if (action === "resume") {
        useTimerStore.getState().resume();
      }
    };

    window.__kairosNotificationAction = handler;
    notifyNativeTimerNotificationReady();

    return () => {
      if (window.__kairosNotificationAction === handler) {
        delete window.__kairosNotificationAction;
      }
      syncTimerNotification(null);
    };
  }, []);

  useEffect(() => {
    if (notificationStatus !== "granted" || status === "idle") {
      syncTimerNotification(null);
      return;
    }

    const phaseLabel = phaseLabelFor(phase);
    const title =
      activeTaskName?.trim() ||
      customIntention?.trim() ||
      selectedCategoryName ||
      phaseLabel;
    const accentColor =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--c-primary")
        .trim() || undefined;

    const payload: TimerNotificationPayload = {
      status,
      phase,
      phaseLabel,
      title,
      accentColor,
      deadlineAt: deadlineAt ?? undefined,
      overtimeAnchorAt: overtimeAnchorAt ?? undefined,
      remainingSeconds: pausedRemaining ?? undefined,
    };
    syncTimerNotification(payload);
  }, [
    status,
    phase,
    deadlineAt,
    overtimeAnchorAt,
    pausedRemaining,
    activeTaskName,
    customIntention,
    selectedCategoryName,
    notificationStatus,
  ]);
}
