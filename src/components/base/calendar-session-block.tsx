import { CheckCircle2, Circle, Clock, Tag } from "lucide-react";
import { cn } from "@/lib/cn";
import type { WeekSession } from "@/lib/db";
import { formatTimeAmPm } from "@/lib/time";

interface CalendarSessionBlockProps {
  session: WeekSession;
  topPx: number;
  heightPx: number;
}

function getTimeRange(session: WeekSession): string {
  const start = new Date(session.started_at);
  const end = new Date(start.getTime() + session.duration_sec * 1000);
  return `${formatTimeAmPm(start)} – ${formatTimeAmPm(end)}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function CalendarSessionBlock({
  session,
  topPx,
  heightPx,
}: CalendarSessionBlockProps) {
  const isWork = session.phase === "work";
  const isBreak = session.phase === "break";

  const title = session.task_name || session.intention || "";
  const showDescription =
    !isWork && session.intention && session.intention !== title;
  const timeRange = getTimeRange(session);
  // The card has overflow-hidden, so rows that cannot fit would clip instead
  // of reflow. Budget (md sizes, 2-line title worst case): label + title ends
  // ~84px, +time row ~105px, +category badge ~137px. 92–105-minute cards are
  // 98–112px tall and 113–134-minute cards 120–143px — drop the lower-priority
  // rows there instead of letting them clip (CodeRabbit finding).
  const showTime = heightPx >= 112;
  const showCategory = heightPx >= 144;
  // MIN_BLOCK_HEIGHT is 36px (short sessions): padding + type label + title
  // cannot fit there, so blocks under one hour row show a single-line title
  // only — the phase color already communicates work vs break.
  const showLabel = heightPx >= 64;
  const compactTitle = heightPx < 64;

  const catColor = session.category_color || undefined;

  const bgColor = isWork && catColor ? catColor : undefined;
  const borderColor = isWork && catColor ? hexToRgba(catColor, 0.6) : undefined;

  return (
    <div
      className={cn(
        "absolute left-1 right-1 md:left-2 md:right-2 rounded-lg md:rounded-xl px-3 py-2 md:px-3 md:py-3 shadow-sm border cursor-pointer z-10 overflow-hidden group transition-shadow hover:shadow-md flex flex-col",
        isWork
          ? "text-white"
          : "bg-sahara-card text-sahara-text border-sahara-border",
      )}
      style={{
        top: topPx,
        height: heightPx,
        ...(bgColor && { backgroundColor: bgColor }),
        ...(borderColor && { borderColor }),
      }}
    >
      {/* Type Label */}
      {showLabel && (
        <div
          className={cn(
            "font-bold text-xs md:text-sm leading-tight mb-1",
            isWork ? "text-white" : "text-sahara-text",
          )}
        >
          {isWork ? "Work" : "Break"}
        </div>
      )}

      {/* Title / Task Name */}
      {title && (
        <div className="flex items-start justify-between gap-1 md:gap-1 mb-1">
          <span
            className={cn(
              "font-semibold text-xs md:text-xs leading-tight",
              compactTitle ? "min-w-0 truncate" : "line-clamp-2",
              isWork ? "text-white" : "text-sahara-text",
            )}
          >
            {title}
          </span>
          {isWork && (
            <CheckCircle2 className="size-3 md:w-4 md:h-4 shrink-0 mt-1 text-white/80" />
          )}
        </div>
      )}

      {isBreak && (
        <Circle className="size-3 md:w-4 md:h-4 mt-auto mb-1 md:mb-1 text-sahara-text-muted" />
      )}

      {showDescription && (
        <p
          className={cn(
            "text-sm md:text-sm leading-snug line-clamp-2 mb-1 md:mb-1",
            isWork ? "text-white/80" : "text-sahara-text-muted",
          )}
        >
          {session.intention}
        </p>
      )}

      {isWork && showCategory && session.category_name && (
        <div className="mb-1 md:mb-2">
          <span
            className={cn(
              "inline-flex items-center px-2 py-1 rounded-md text-xs md:text-xs font-semibold uppercase tracking-wide",
              catColor ? "text-white" : "bg-white/20 text-white",
            )}
            style={
              catColor
                ? {
                    backgroundColor: hexToRgba(catColor, 0.25),
                    color: "#fff",
                  }
                : undefined
            }
          >
            {session.category_name}
          </span>
        </div>
      )}

      {/* Time Range — hidden on cards too short to fit it without clipping */}
      {showTime && (
        <div className="flex items-center gap-1 md:gap-2 mt-auto pt-1 md:pt-1">
          {isBreak ? (
            <Tag className="size-3 md:w-3 md:h-3 text-sahara-text-muted" />
          ) : (
            <Clock className="size-3 md:w-3 md:h-3 text-white/70" />
          )}
          <span
            className={cn(
              "text-xs md:text-xs font-medium tabular-nums tracking-wide",
              isWork ? "text-white/80" : "text-sahara-text-muted",
            )}
          >
            {timeRange}
          </span>
        </div>
      )}
    </div>
  );
}
