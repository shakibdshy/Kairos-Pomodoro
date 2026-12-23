import { m } from "framer-motion";
import { ArrowRight, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { FinishSessionModal } from "@/components/base/finish-session-modal";
import { PresetSelector } from "@/components/base/preset-selector";
import { TimerDisplay } from "@/components/base/timer-display";
import { IntentionSelector } from "@/components/intention-selector";
import { TaskSelector } from "@/components/task-selector";
import { FocusCompleteActions } from "@/components/timer/focus-complete-actions";
import { FullscreenTaskLabel } from "@/components/timer/fullscreen-task-label";
import { IdleActions } from "@/components/timer/idle-actions";
import { NotificationPrePrompt } from "@/components/timer/notification-pre-prompt";
import { RunningActions } from "@/components/timer/running-actions";
import { useTimerSelectors } from "@/components/timer/use-timer-selectors";
import { Button } from "@/components/ui/button";
import type { SessionMood } from "@/features/timer/timer-types";
import { useTimerStore } from "@/features/timer/use-timer-store";

export function TimerControls() {
  const {
    timerStyle,
    phase,
    status,
    secondsRemaining,
    totalSeconds,
    overtimeSeconds,
    durations,
    selectedCategory,
    customIntention,
    isFocusComplete,
    isWorkPhase,
    detectedBreakPhase,
    isFocus,
    isBreak,
    isFullscreenFocus,
    startTimeAmPm,
    endTimeAmPm,
    focusedDurationLabel,
    focusWindowLabel,
  } = useTimerSelectors();

  const setPhase = useTimerStore((s) => s.setPhase);
  const adjustDuration = useTimerStore((s) => s.adjustDuration);
  const finishSession = useTimerStore((s) => s.finishSession);
  const abandonSession = useTimerStore((s) => s.abandonSession);
  const confirmStartNextPhase = useTimerStore((s) => s.confirmStartNextPhase);
  const setSelectedCategory = useTimerStore((s) => s.setSelectedCategory);
  const setCustomIntention = useTimerStore((s) => s.setCustomIntention);
  const setDurationForCurrentPhase = useTimerStore(
    (s) => s.setDurationForCurrentPhase,
  );

  const [showFinishModal, setShowFinishModal] = useState(false);
  const [modalMode, setModalMode] = useState<"finish" | "nextPhase">("finish");

  const handleFinishWithReflection = async (data: {
    mood: SessionMood;
    notes: string;
  }) => {
    if (modalMode === "nextPhase") {
      await confirmStartNextPhase(data.mood, data.notes);
    } else {
      await finishSession(data.mood, data.notes);
    }
    setShowFinishModal(false);
  };

  return (
    <m.div className="flex w-full md:w-fit max-w-full flex-col items-center gap-2.5 sm:gap-5 md:gap-8">
      {/* Stable chrome slot: keep the timer's natural position fixed while the mode changes. */}
      <div className="grid w-full items-center">
        <m.div
          initial={false}
          animate={
            isFullscreenFocus ? { opacity: 1, y: 0 } : { opacity: 0, y: -10 }
          }
          transition={{ duration: 0.2, ease: "easeOut" }}
          aria-hidden={!isFullscreenFocus}
          inert={!isFullscreenFocus}
          className={`[grid-area:1/1] justify-self-center ${
            !isFullscreenFocus ? "pointer-events-none" : ""
          }`}
        >
          <FullscreenTaskLabel />
        </m.div>

        <m.div
          initial={false}
          animate={
            isFullscreenFocus ? { opacity: 0, y: -10 } : { opacity: 1, y: 0 }
          }
          transition={{ duration: 0.2, ease: "easeOut" }}
          aria-hidden={isFullscreenFocus}
          inert={isFullscreenFocus}
          className={`[grid-area:1/1] flex w-full flex-col items-center gap-2.5 md:gap-5 ${
            isFullscreenFocus ? "pointer-events-none max-sm:hidden" : ""
          }`}
        >
          {/* Top Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* A fieldset is the native grouping element. Tailwind's preflight
                zeroes its default margin/padding/border, so it renders exactly
                like the previous div. */}
            <fieldset
              className="flex bg-sahara-card p-1 rounded-full border border-sahara-border/20"
              aria-label="Timer phase"
            >
              <Button
                variant="ghost"
                size="sm"
                intent="default"
                shape="rounded-full"
                active={isFocus}
                onClick={() => setPhase("work")}
                disabled={status !== "idle"}
                className="px-3 sm:px-4 md:px-6 py-2 max-sm:min-h-10 text-[10px] sm:text-xs font-bold tracking-wider"
              >
                Focus
              </Button>
              <Button
                variant="ghost"
                size="sm"
                intent="default"
                shape="rounded-full"
                active={isBreak}
                onClick={() => setPhase(detectedBreakPhase)}
                disabled={status !== "idle"}
                className="px-3 sm:px-4 md:px-6 py-2 max-sm:min-h-10 text-[10px] sm:text-xs font-bold tracking-wider"
              >
                Break
              </Button>
            </fieldset>
            <div className="w-px h-6 bg-sahara-border/20" />
            <PresetSelector />
          </div>

          {/* Task & Intention Selectors: equal columns on phones so the two
              pills stay aligned instead of wrapping to different widths. */}
          <div className="grid w-full max-w-sm grid-cols-2 gap-2 sm:flex sm:w-auto sm:max-w-none sm:flex-wrap sm:items-center sm:justify-center sm:gap-3">
            <TaskSelector disabled={status !== "idle"} />
            <IntentionSelector
              selectedCategory={selectedCategory}
              onSelect={setSelectedCategory}
              customIntention={customIntention}
              onCustomIntentionChange={setCustomIntention}
              disabled={status !== "idle"}
            />
          </div>
        </m.div>
      </div>

      {/* Timer Display */}
      <div>
        <TimerDisplay
          secondsRemaining={secondsRemaining}
          totalSeconds={totalSeconds}
          phase={phase}
          overtimeSeconds={overtimeSeconds}
          editable={status === "idle"}
          onDurationChange={setDurationForCurrentPhase}
          style={timerStyle}
        />
      </div>

      {/* Duration Adjuster with Time Range */}
      <div className="flex items-center gap-2 md:gap-3">
        <Button
          variant="outline"
          size="icon"
          intent="default"
          shape="rounded-full"
          aria-label="Remove five minutes"
          onClick={() => adjustDuration(-5)}
          className="border-sahara-border/30 text-sahara-text-secondary hover:border-sahara-primary/40 hover:text-sahara-primary shrink-0 max-sm:h-10 max-sm:w-10 max-sm:p-0"
        >
          <Minus className="size-3 md:w-3.5 md:h-3.5" />
        </Button>

        <div className="inline-flex items-center gap-1.5 md:gap-2.5 px-2.5 sm:px-4 py-1.5 md:py-2 rounded-full border border-sahara-border/30 bg-sahara-surface shadow-sm">
          <span className="text-xs md:text-sm font-semibold text-sahara-text tabular-nums tracking-wide">
            {startTimeAmPm}
          </span>
          <ArrowRight className="size-2.5 md:w-3.5 md:h-3.5 text-sahara-text-muted" />
          <span className="text-xs md:text-sm font-semibold text-sahara-text tabular-nums tracking-wide">
            {endTimeAmPm}
          </span>
        </div>

        <Button
          variant="outline"
          size="icon"
          intent="default"
          shape="rounded-full"
          aria-label="Add five minutes"
          onClick={() => adjustDuration(5)}
          className="border-sahara-border/30 text-sahara-text-secondary hover:border-sahara-primary/40 hover:text-sahara-primary shrink-0 max-sm:h-10 max-sm:w-10 max-sm:p-0"
        >
          <Plus className="size-3 md:w-3.5 md:h-3.5" />
        </Button>
      </div>

      {/* Action Buttons */}
      <div className="flex w-full max-w-lg flex-wrap items-center justify-center gap-2 md:max-w-none md:gap-4">
        {isFocusComplete ? (
          <FocusCompleteActions
            isWorkPhase={isWorkPhase}
            overtimeSeconds={overtimeSeconds}
            isFullscreenFocus={isFullscreenFocus}
            onStartBreak={() => {
              setModalMode("nextPhase");
              setShowFinishModal(true);
            }}
          />
        ) : status === "idle" ? (
          <IdleActions
            phase={phase}
            secondsRemaining={secondsRemaining}
            durations={durations}
            isFullscreenFocus={isFullscreenFocus}
          />
        ) : (
          <RunningActions
            status={status}
            isFullscreenFocus={isFullscreenFocus}
            onFinish={() => {
              setModalMode("finish");
              setShowFinishModal(true);
            }}
            onAbandon={() => abandonSession()}
          />
        )}
      </div>

      <FinishSessionModal
        open={showFinishModal}
        onClose={() => setShowFinishModal(false)}
        onSubmit={handleFinishWithReflection}
        category={selectedCategory}
        focusedDurationLabel={focusedDurationLabel}
        focusWindowLabel={focusWindowLabel}
      />

      {/* Android first-start notification pre-prompt, shown only while a
          session runs and the system permission is still undecided. */}
      <NotificationPrePrompt />
    </m.div>
  );
}
