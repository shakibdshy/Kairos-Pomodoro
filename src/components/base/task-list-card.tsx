import {
  CheckCircle2,
  Clock,
  Edit3,
  MoreVertical,
  Play,
  Target,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { ModalOverlay } from "@/components/ui/modal-overlay";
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
  /** Compact overview tile used by the phone/tablet grid view. */
  gridMode?: boolean;
}

export function TaskListCard({
  task,
  isActive,
  onToggleActive,
  onFocus,
  onEdit,
  onDelete,
  onCompletePomo,
  gridMode = false,
}: TaskListCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isDone = task.completed_pomos >= task.estimated_pomos;
  const progress = Math.min(
    100,
    Math.round(
      (task.completed_pomos / Math.max(1, task.estimated_pomos)) * 100,
    ),
  );

  const rowActions = (
    <>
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
              <Play className="size-4 text-sahara-primary fill-sahara-primary group-hover/play:scale-110 transition-transform" />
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
            <CheckCircle2 className="size-4 text-sahara-success" />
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
        <Edit3 className="size-4 text-sahara-text-muted hover:text-sahara-text" />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        className="flex size-9 items-center justify-center rounded-lg hover:bg-sahara-danger/10 transition-colors cursor-pointer md:size-auto md:p-1"
        title="Delete task"
      >
        <Trash2 className="size-4 text-sahara-danger" />
      </button>
    </>
  );

  // Grid tiles are an overview: compact content with a corner menu that opens
  // the full task actions, instead of cramming the list action row into a tile.
  const tileActions = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={task.name}
      className="flex flex-col gap-1 p-4"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <p className="font-serif text-xl text-sahara-text">{task.name}</p>
      <div className="mt-2 flex flex-col gap-1">
        {!isDone && onFocus && (
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onFocus();
            }}
            className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-bold text-sahara-primary hover:bg-sahara-primary/10"
          >
            <Play className="size-4 fill-current" />
            Start Focus
          </button>
        )}
        {!isDone && (
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onCompletePomo();
            }}
            className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-bold text-sahara-text hover:bg-sahara-card"
          >
            <CheckCircle2 className="size-4 text-sahara-success" />
            Complete pomodoro
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onEdit();
          }}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-bold text-sahara-text hover:bg-sahara-card"
        >
          <Edit3 className="size-4 text-sahara-text-muted" />
          Edit task
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onDelete();
          }}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-bold text-sahara-danger hover:bg-sahara-danger/10"
        >
          <Trash2 className="size-4" />
          Delete task
        </button>
      </div>
    </div>
  );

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
        "group relative border rounded-xl md:rounded-2xl transition-all cursor-pointer",
        gridMode
          ? "flex h-full flex-col bg-sahara-card/60 border-sahara-border/20 p-2"
          : "bg-sahara-surface border-sahara-border/15 p-3 md:p-5 max-sm:px-2",
        isDone
          ? "opacity-60 hover:opacity-80 border-sahara-border/10"
          : "hover:border-sahara-primary/25 hover:shadow-sm",
        isActive &&
          !isDone &&
          "border-sahara-primary bg-sahara-primary-light/30 shadow-lg shadow-sahara-primary/5",
      )}
    >
      <div
        className={cn(
          "kairos-task-header flex items-center justify-between gap-0 sm:gap-1",
          gridMode ? "mb-1" : "mb-2 md:mb-3",
        )}
      >
        <span
          className={cn(
            "min-w-0 truncate px-2 py-1 rounded-md text-xs font-bold uppercase tracking-tight",
            gridMode && "max-w-full",
            isActive
              ? "bg-sahara-primary-light text-sahara-primary"
              : "bg-sahara-bg/80 text-sahara-text-muted",
          )}
        >
          {task.project || "General"}
        </span>
        {gridMode ? (
          <button
            type="button"
            aria-label="Task actions"
            title="Task actions"
            aria-haspopup="dialog"
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen(true);
            }}
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-sahara-text-muted hover:bg-sahara-bg hover:text-sahara-text transition-colors cursor-pointer"
          >
            <MoreVertical className="size-4" />
          </button>
        ) : (
          <div className="kairos-task-actions flex items-center justify-end gap-0 sm:gap-1 transition-opacity shrink-0">
            {rowActions}
          </div>
        )}
      </div>

      <h3
        className={cn(
          "font-serif leading-snug",
          gridMode
            ? "line-clamp-2 min-h-[2.6em] break-words text-sm"
            : "text-base md:text-lg",
          isDone ? "line-through text-sahara-text-muted" : "text-sahara-text",
        )}
      >
        {task.name}
      </h3>

      <div
        className={cn(
          "flex items-center flex-wrap",
          gridMode ? "gap-1 mt-1" : "gap-3 mt-2 md:mt-3",
        )}
      >
        <div className="flex items-center gap-2">
          <Target className="size-3 md:w-4 md:h-4 text-sahara-primary" />
          <span className="text-xs font-bold text-sahara-text-secondary tabular-nums">
            {task.completed_pomos}/{task.estimated_pomos}{" "}
            <span className="text-sahara-text-muted font-normal">pomos</span>
          </span>
        </div>

        {isActive && !isDone && (
          <div className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-sahara-success/10 text-sahara-success text-xs font-bold uppercase tracking-wider">
            <Clock className="size-3 animate-pulse" />
            Active
          </div>
        )}

        {isDone && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-sahara-bg text-sahara-text-muted text-xs font-bold uppercase tracking-wider">
            <CheckCircle2 className="size-3" />
            Done
          </span>
        )}
      </div>

      {task.estimated_pomos > 0 && (
        <div
          className={cn(
            "h-2 bg-sahara-bg/60 rounded-full overflow-hidden",
            gridMode ? "mt-2" : "mt-2 md:mt-3",
          )}
        >
          <div
            className={cn(
              "h-full rounded-full transition-all duration-500",
              isDone ? "bg-sahara-success" : "bg-sahara-primary",
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {gridMode && (
        <ModalOverlay
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          maxWidth="max-w-xs"
        >
          {tileActions}
        </ModalOverlay>
      )}
    </div>
  );
}
