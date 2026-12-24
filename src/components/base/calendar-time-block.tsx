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

  // `text-left`/`items-stretch` compensate for the button UA defaults
  // (centered text, flex-start children) so the card renders as before.
  const cardClassName = cn(
    "h-full w-full rounded-lg border-2 px-2 py-2 flex flex-col justify-start items-stretch overflow-hidden transition-all text-left hover:shadow-md",
    isLogged ? "bg-sahara-bg/80" : "border-dashed bg-sahara-bg/60",
  );

  const cardContent = (
    <div className="flex items-start gap-2">
      <span
        className="size-2 rounded-full shrink-0 mt-1"
        style={{ backgroundColor: color }}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-sahara-text leading-tight truncate">
          {label}
        </p>
        {!isShort && (
          // text-xs keeps the range inside a one-hour (64px) block: with the
          // 16px text-sm type it wrapped and its second line clipped under
          // overflow-hidden (CodeRabbit finding).
          <p className="text-xs text-sahara-text-muted tabular-nums mt-1">
            {formatRange(block.start_time, block.end_time)}
          </p>
        )}
      </div>
    </div>
  );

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
    >
      {/* The card is a real button when it has a view action. The hover actions
          live outside it so a button is never nested inside another button. */}
      {onView ? (
        <button
          type="button"
          className={cn(cardClassName, "cursor-pointer")}
          style={{ borderColor: color }}
          onClick={(e) => {
            e.stopPropagation();
            onView(block);
          }}
          aria-label={`View details for ${label}`}
        >
          {cardContent}
        </button>
      ) : (
        <div className={cardClassName} style={{ borderColor: color }}>
          {cardContent}
        </div>
      )}

      {/* Hover actions. They are siblings of the card button and stop
          propagation so their click never reaches the card or the grid cell
          underneath. */}
      {/* Hidden actions must not be hit-testable: the coarse-pointer 44px
          floor enlarges them, and an invisible Delete button would otherwise
          intercept a tap meant for the card. They become interactive only
          while the group is hovered or holds focus. */}
      <div className="absolute top-1 right-1 flex gap-1 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
        {onStartFocus && !isLogged && (
          <button
            type="button"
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
            type="button"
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
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(block);
            }}
            className="p-1 rounded bg-sahara-surface/90 shadow-sm text-sahara-text-muted hover:text-sahara-danger hover:bg-sahara-surface"
            title="Delete"
          >
            <Trash2 className="size-3" />
          </button>
        )}
      </div>
    </div>
  );
}
