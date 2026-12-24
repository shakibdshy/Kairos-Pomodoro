import {
  Hash,
  Maximize2,
  Pause,
  Play,
  SkipForward,
  Square,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTaskStore } from "@/features/tasks/use-task-store";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { cn } from "@/lib/cn";
import { runDetached } from "@/lib/run-detached";
import { formatDuration } from "@/lib/session-utils";

export function TimerMiniPlayer() {
  const location = useLocation();
  const navigate = useNavigate();

  const {
    phase,
    status,
    secondsRemaining,
    totalSeconds,
    overtimeSeconds,
    activeTaskId,
    selectedCategory,
    pause,
    resume,
    skip,
    finishSession,
  } = useTimerStore();

  const tasks = useTaskStore((s) => s.tasks);
  const activeTask = tasks.find((t) => t.id === activeTaskId);

  // Only show if a session is active (running, paused, or complete)
  // and we are NOT on the timer page
  const isTimerPage =
    location.pathname === "/" || location.pathname === "/timer";
  const isActive = status !== "idle";

  if (isTimerPage || !isActive) return null;

  const progress =
    status === "focus_complete" || totalSeconds <= 0
      ? 100
      : Math.max(
          0,
          Math.min(
            100,
            ((totalSeconds - secondsRemaining) / totalSeconds) * 100,
          ),
        );

  const displayTime =
    status === "focus_complete" ? overtimeSeconds : secondsRemaining;

  const phaseLabel = phase === "work" ? "Focus" : "Break";
  const accentColor = selectedCategory?.color || "var(--color-sahara-primary)";

  return (
    <div className="kairos-mini-player animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="bg-sahara-surface/80 backdrop-blur-2xl border border-sahara-border/20 rounded-2xl p-3 md:p-4 shadow-2xl shadow-sahara-text/20 flex items-center gap-1 sm:gap-4 md:gap-6">
        {/* Progress & Exit */}
        <button
          type="button"
          onClick={() => navigate("/")}
          className="kairos-mini-progress group relative size-10 sm:size-12 md:w-14 md:h-14 rounded-xl flex items-center justify-center shrink-0 overflow-hidden"
        >
          <div
            className="absolute inset-0 bg-sahara-card opacity-40"
            style={{
              background: `conic-gradient(${accentColor} ${progress}%, transparent 0)`,
            }}
          />
          <div className="absolute inset-1 bg-sahara-surface rounded-lg flex items-center justify-center transition-transform group-hover:scale-95">
            <Maximize2 className="size-5 text-sahara-text-secondary group-hover:text-sahara-primary transition-colors" />
          </div>
        </button>

        {/* Task Info */}
        <div className="flex-1 min-w-0">
          <div className="flex min-w-0 items-center gap-2 mb-1">
            <span
              className="shrink-0 whitespace-nowrap text-xs font-black uppercase tracking-widest px-2 py-1 rounded bg-sahara-primary/10 text-sahara-primary"
              style={{
                color: accentColor,
                backgroundColor: `color-mix(in srgb, ${accentColor} 15%, transparent)`,
              }}
            >
              {phaseLabel}
            </span>
            <span
              className={cn(
                "shrink-0 tabular-nums text-sm font-black tracking-tight sm:hidden",
                status === "focus_complete"
                  ? "text-sahara-primary animate-pulse"
                  : "text-sahara-text",
              )}
            >
              {formatDuration(displayTime)}
            </span>
            {selectedCategory && (
              <div className="hidden sm:flex items-center gap-1 min-w-0">
                <Hash className="size-3 text-sahara-text-muted" />
                <span className="text-xs font-bold text-sahara-text-muted truncate">
                  {selectedCategory.name}
                </span>
              </div>
            )}
          </div>
          <h4 className="text-xs sm:text-sm md:text-base font-semibold text-sahara-text truncate leading-tight">
            {activeTask?.name || "Independent Session"}
          </h4>
        </div>

        {/* Timer & Controls */}
        <div className="flex items-center gap-2 sm:gap-3 md:gap-5 shrink-0">
          <div className="hidden text-right tabular-nums sm:block">
            <p
              className={cn(
                "text-base sm:text-lg md:text-xl font-black tracking-tight",
                status === "focus_complete"
                  ? "text-sahara-primary animate-pulse"
                  : "text-sahara-text",
              )}
            >
              {formatDuration(displayTime)}
            </p>
            {status === "focus_complete" && (
              <p className="text-xs font-black uppercase text-sahara-primary/60 tracking-tighter -mt-1">
                Overtime
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {status === "running" ? (
              <button
                type="button"
                onClick={pause}
                className="size-10 md:w-11 md:h-11 rounded-full bg-sahara-surface border border-sahara-border/10 flex items-center justify-center text-sahara-text hover:bg-sahara-card transition-colors shadow-sm"
              >
                <Pause className="size-5" fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                onClick={resume}
                className="size-10 md:w-11 md:h-11 rounded-full bg-sahara-primary flex items-center justify-center text-sahara-on-primary hover:brightness-110 transition-all shadow-lg shadow-sahara-primary/20 scale-105"
              >
                <Play className="size-5 ml-1" fill="currentColor" />
              </button>
            )}

            {status === "focus_complete" ? (
              <button
                type="button"
                onClick={() => runDetached("Finish session", finishSession)}
                className="size-10 md:w-11 md:h-11 rounded-full bg-sahara-success flex items-center justify-center text-sahara-on-success hover:brightness-110 transition-all shadow-lg shadow-sahara-success/25"
              >
                <Square className="size-4 md:w-5 md:h-5" fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                onClick={skip}
                className="flex size-10 md:w-11 md:h-11 rounded-full bg-sahara-surface border border-sahara-border/10 items-center justify-center text-sahara-text-muted hover:text-sahara-text hover:bg-sahara-card transition-colors"
                title="Skip Phase"
              >
                <SkipForward
                  className="size-4 md:w-5 md:h-5"
                  fill="currentColor"
                />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
