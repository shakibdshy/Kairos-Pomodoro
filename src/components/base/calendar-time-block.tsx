import { Pencil, Play, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { DEFAULT_CATEGORY_COLOR } from "@/lib/constants";
import type { TimeBlockWithMeta } from "@/lib/db";
import { BLOCK_STACK_OFFSET, MIN_BLOCK_HEIGHT } from "./calendar-grid";

interface CalendarTimeBlockProps {
  block: TimeBlockWithMeta;
  topPx: number;
  heightPx: number;
  columnIndex?: number;
  columnCount?: number;
  stackIndex?: number;
  onView?: (block: TimeBlockWithMeta) => void;
  onEdit?: (block: TimeBlockWithMeta) => void;
  onDelete?: (block: TimeBlockWithMeta) => void;
  onStartFocus?: (block: TimeBlockWithMeta) => void;
}

function formatRange(startStr: string, endStr: string): string {
  const fmt = (s: string) => {
    const d = new Date(s);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  return `${fmt(startStr)} – ${fmt(endStr)}`;
}

/** Planned time block on the calendar — visually distinct (dashed) from completed sessions. */
export function CalendarTimeBlock({
  block,
  topPx,
  heightPx,
  columnIndex = 0,
  columnCount = 1,
  stackIndex = 0,
  onView,
  onEdit,
  onDelete,
  onStartFocus,
}: CalendarTimeBlockProps) {
  const color = block.color || block.category_color || DEFAULT_CATEGORY_COLOR;
  const label =
    block.title || block.task_name || block.category_name || "Focus block";
  const isShort = heightPx < 56;
  // A block linked to a session has already been logged as focus time, so it
  // counts toward stats — render it solid (like a completed session) instead
  // of dashed, and drop the "start focus" action.
  const isLogged = block.session_id != null;

  return (
    <div
      className="absolute left-0 z-20 group cursor-pointer"
      style={{
        // Keep the time-derived top intact; this is only a small visual nudge
        // so overlapping logs remain readable without drifting into another
        // hour row.
        top: topPx + stackIndex * BLOCK_STACK_OFFSET,
        height: Math.max(heightPx, MIN_BLOCK_HEIGHT),
        left: `${(columnIndex / columnCount) * 100}%`,
        width: `${100 / columnCount}%`,
        paddingLeft: 4,
        paddingRight: 4,
      }}
      onClick={(e) => {
        e.stopPropagation();
        onView?.(block);
      }}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && onView) {
          e.preventDefault();
          onView(block);
        }
      }}
      role={onView ? "button" : undefined}
      tabIndex={onView ? 0 : undefined}
      aria-label={onView ? `View details for ${label}` : undefined}
    >
      <div
        className={cn(
          "h-full w-full rounded-lg border-2 px-2 py-1.5 flex flex-col justify-start overflow-hidden transition-all hover:shadow-md",
          isLogged
            ? "bg-sahara-bg/80 backdrop-blur-sm"
            : "border-dashed bg-sahara-bg/60 backdrop-blur-sm",
        )}
        style={{ borderColor: color }}
      >
        <div className="flex items-start gap-1.5">
          <span
            className="size-2 rounded-full shrink-0 mt-0.5"
            style={{ backgroundColor: color }}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-sahara-text leading-tight truncate">
              {label}
            </p>
            {!isShort && (
              <p className="text-[9px] text-sahara-text-muted tabular-nums mt-0.5">
                {formatRange(block.start_time, block.end_time)}
              </p>
            )}
          </div>
        </div>

        {/* Hover actions. The buttons stop propagation on both click and
            keydown so Enter/Space stay exclusive to their own action and never
            bubble up to the card-level onView keyboard handler. */}
        <div
          className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
          onKeyDown={(e) => e.stopPropagation()}
        >
          {onStartFocus && !isLogged && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onStartFocus(block);
              }}
              className="p-1 rounded bg-sahara-surface/90 shadow-sm text-sahara-primary hover:bg-sahara-surface"
              title="Start focus session"
            >
              <Play className="size-3" />
            </button>
          )}
          {onEdit && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit(block);
              }}
              className="p-1 rounded bg-sahara-surface/90 shadow-sm text-sahara-text-muted hover:text-sahara-primary hover:bg-sahara-surface"
              title="Edit"
            >
              <Pencil className="size-3" />
            </button>
          )}
          {onDelete && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(block);
              }}
              className="p-1 rounded bg-sahara-surface/90 shadow-sm text-sahara-text-muted hover:text-red-500 hover:bg-sahara-surface"
              title="Delete"
            >
              <Trash2 className="size-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
