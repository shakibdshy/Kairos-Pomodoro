import { useMemo } from "react";
import { useSettingsStore } from "@/features/settings/use-settings-store";
import {
  focusedSeconds,
  resolveLongBreakCadence,
} from "@/features/timer/timer-helpers";
import type { TimerPhase } from "@/features/timer/timer-types";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { useUIStore } from "@/features/ui/use-ui-store";
import { formatFocusedDuration, formatTimeAmPm } from "@/lib/time";

export function useTimerSelectors() {
  const timerStyle = useSettingsStore((s) => s.settings.timerStyle);
  const pomosBeforeLongBreak = useSettingsStore(
    (s) => s.settings.pomosBeforeLongBreak,
  );
  const phase = useTimerStore((s) => s.phase);
  const status = useTimerStore((s) => s.status);
  const secondsRemaining = useTimerStore((s) => s.secondsRemaining);
  const totalSeconds = useTimerStore((s) => s.totalSeconds);
  const overtimeSeconds = useTimerStore((s) => s.overtimeSeconds);
  const durations = useTimerStore((s) => s.durations);
  const completedPomos = useTimerStore((s) => s.completedPomos);
  const startedAt = useTimerStore((s) => s.startedAt);
  const selectedCategory = useTimerStore((s) => s.selectedCategory);
  const customIntention = useTimerStore((s) => s.customIntention);
  const isFullscreenFocus = useUIStore((s) => s.isFullscreenFocus);

  const isFocus = phase === "work";
  const isBreak = phase === "short_break" || phase === "long_break";
  const isFocusComplete = status === "focus_complete";
  const isWorkPhase = phase === "work";
  const durationMinutes = Math.round(totalSeconds / 60);

  const detectedBreakPhase: TimerPhase =
    completedPomos > 0 &&
    completedPomos % resolveLongBreakCadence(pomosBeforeLongBreak) === 0
      ? "long_break"
      : "short_break";

  const [endTime, startTime] = useMemo(() => {
    const end = isFocusComplete
      ? new Date()
      : new Date(Date.now() + secondsRemaining * 1000);
    const start = new Date(end.getTime() - totalSeconds * 1000);
    return [end, start];
  }, [secondsRemaining, totalSeconds, isFocusComplete]);

  // Finish-summary values: focused time anchored to the session's real start,
  // so a session paused for hours still shows its true focus window. Without a
  // live start there is no honest window to show — never back-compute one.
  const focusedSec = focusedSeconds({
    totalSeconds,
    secondsRemaining,
    overtimeSeconds,
  });
  const focusWindowLabel = startedAt
    ? (() => {
        const focusStart = new Date(startedAt);
        const focusEnd = new Date(focusStart.getTime() + focusedSec * 1000);
        return `${formatTimeAmPm(focusStart)} → ${formatTimeAmPm(focusEnd)}`;
      })()
    : "";

  return {
    timerStyle,
    phase,
    status,
    secondsRemaining,
    totalSeconds,
    overtimeSeconds,
    durations,
    completedPomos,
    selectedCategory,
    customIntention,
    isFullscreenFocus,
    isFocus,
    isBreak,
    isFocusComplete,
    isWorkPhase,
    durationMinutes,
    focusedDurationLabel: formatFocusedDuration(focusedSec),
    focusWindowLabel,
    detectedBreakPhase,
    startTime,
    endTime,
    startTimeAmPm: formatTimeAmPm(startTime),
    endTimeAmPm: formatTimeAmPm(endTime),
  };
}
