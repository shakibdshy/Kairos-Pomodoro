import { CheckCircle2, Clock, Edit3, Play, Target, Trash2 } from "lucide-react";
import type { Task } from "@/features/tasks/task-types";
import { cn } from "@/lib/cn";

interface TaskListCardProps {
  task: Task;
  isActive: boolean;
  onToggleActive: () => void;
  onFocus?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onCompletePomo: () => void;
}

export function TaskListCard({
  task,
  isActive,
  onToggleActive,
  onFocus,
  onEdit,
  onDelete,
  onCompletePomo,
}: TaskListCardProps) {
  const isDone = task.completed_pomos >= task.estimated_pomos;

  return (
    // A real <button> is unusable here: the card nests its own action buttons
    // (focus/complete/edit/delete) so it would be invalid HTML, and `display`
    // would flip from block to inline-block. Keeping the div also avoids
    // re-deriving the whole card's keyboard model.
    // biome-ignore lint/a11y/useSemanticElements: nested action buttons make <button> invalid here and would change layout
    <div
      role="button"
      tabIndex={0}
      onClick={() => !isDone && onToggleActive()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !isDone) {
          e.preventDefault();
          onToggleActive();
        }
      }}
      className={cn(
        "group relative bg-sahara-surface border border-sahara-border/15 rounded-xl md:rounded-2xl p-3.5 md:p-5 transition-all cursor-pointer",
        isDone
          ? "opacity-60 hover:opacity-80 border-sahara-border/10"
          : "hover:border-sahara-primary/25 hover:shadow-sm",
        isActive &&
          !isDone &&
          "border-sahara-primary shadow-lg shadow-sahara-primary/5",
      )}
    >
      <div className="flex items-start justify-between gap-1.5 sm:gap-2 mb-2 md:mb-3">
        <span
          className={cn(
            "min-w-0 truncate px-1.5 sm:px-2 py-0.5 rounded-md text-[9px] md:text-[10px] font-bold uppercase tracking-wider max-w-[45%]",
            isActive
              ? "bg-sahara-primary-light text-sahara-primary"
              : "bg-sahara-card text-sahara-text-muted",
          )}
        >
          {task.project || "General"}
        </span>
        {/* Mobile has no hover, so the row actions stay visible and use
            touch-friendly targets there; desktop keeps the compact hover reveal. */}
        <div className="flex items-center gap-0.5 sm:gap-1 opacity-100 transition-opacity shrink-0 md:opacity-0 md:group-hover:opacity-100">
          {!isDone && (
            <>
              {onFocus && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFocus();
                  }}
                  className="flex size-9 items-center justify-center rounded-lg hover:bg-sahara-primary/10 transition-colors cursor-pointer group/play md:size-auto md:p-1"
                  title="Start Focus"
                >
                  <Play className="size-3.5 text-sahara-primary fill-sahara-primary group-hover/play:scale-110 transition-transform" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCompletePomo();
                }}
                className="flex size-9 items-center justify-center rounded-lg hover:bg-sahara-card transition-colors cursor-pointer md:size-auto md:p-1"
                title="Complete pomodoro"
              >
                <CheckCircle2 className="size-3.5 text-green-500" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            className="flex size-9 items-center justify-center rounded-lg hover:bg-sahara-card transition-colors cursor-pointer md:size-auto md:p-1"
            title="Edit task"
          >
            <Edit3 className="size-3.5 text-sahara-text-muted hover:text-sahara-text" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="flex size-9 items-center justify-center rounded-lg hover:bg-red-50 transition-colors cursor-pointer md:size-auto md:p-1"
            title="Delete task"
          >
            <Trash2 className="size-3.5 text-red-400" />
          </button>
        </div>
      </div>

      <h3
        className={cn(
          "font-serif text-base md:text-lg leading-snug",
          isDone ? "line-through text-sahara-text-muted" : "text-sahara-text",
        )}
      >
        {task.name}
      </h3>

      <div className="flex items-center gap-3 mt-2 md:mt-3 flex-wrap">
        <div className="flex items-center gap-1.5">
          <Target className="size-3 md:w-3.5 md:h-3.5 text-sahara-primary" />
          <span className="text-[10px] md:text-xs font-bold text-sahara-text-secondary tabular-nums">
            {task.completed_pomos}/{task.estimated_pomos}{" "}
            <span className="text-sahara-text-muted font-normal">pomos</span>
          </span>
        </div>

        {isActive && !isDone && (
          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-500/10 text-green-600 text-[9px] md:text-[10px] font-bold uppercase tracking-wider">
            <Clock className="size-2.5 md:w-3 md:h-3 animate-pulse" />
            Active
          </div>
        )}

        {isDone && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sahara-bg text-sahara-text-muted text-[9px] md:text-[10px] font-bold uppercase tracking-wider">
            <CheckCircle2 className="size-2.5 md:w-3 md:h-3" />
            Done
          </span>
        )}
      </div>

      {task.estimated_pomos > 0 && (
        <div className="mt-2 md:mt-3 h-1.5 bg-sahara-bg/60 rounded-full overflow-hidden">
          <div
            className={cn(
              "h-full rounded-full transition-all duration-500",
              isDone ? "bg-green-500" : "bg-sahara-primary",
            )}
            style={{
              width: `${Math.min(
                100,
                Math.round((task.completed_pomos / task.estimated_pomos) * 100),
              )}%`,
            }}
          />
        </div>
      )}
    </div>
  );
}
