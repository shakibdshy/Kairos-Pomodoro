import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CalendarWeekNavProps {
  weekStart: Date;
  weekEnd: Date;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}

export function CalendarWeekNav({
  weekStart,
  weekEnd,
  onPrev,
  onNext,
  onToday,
}: CalendarWeekNavProps) {
  const formatRange = (start: Date, end: Date) => {
    const s = start.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    const e = end.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: start.getFullYear() !== end.getFullYear() ? "numeric" : undefined,
    });
    return `${s} – ${e}`;
  };

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none sm:gap-2 md:gap-3">
      <Button
        variant="outline"
        size="icon"
        intent="default"
        shape="rounded-full"
        onClick={onPrev}
        aria-label="Previous week"
        title="Previous week"
        className="shrink-0 border-sahara-border/30"
      >
        <ChevronLeft className="size-4" />
      </Button>

      <div className="min-w-0 flex-1 text-center sm:min-w-40">
        <p className="whitespace-normal text-[11px] leading-tight sm:whitespace-nowrap sm:text-xs md:text-sm font-bold text-sahara-text tabular-nums">
          {formatRange(weekStart, weekEnd)}
        </p>
      </div>

      <Button
        variant="outline"
        size="icon"
        intent="default"
        shape="rounded-full"
        onClick={onNext}
        aria-label="Next week"
        title="Next week"
        className="shrink-0 border-sahara-border/30"
      >
        <ChevronRight className="size-4" />
      </Button>

      <Button
        variant="ghost"
        size="sm"
        intent="default"
        onClick={onToday}
        className="ml-0.5 shrink-0 px-2 sm:ml-1 sm:px-4 text-[10px] md:text-xs font-bold tracking-wider uppercase text-sahara-primary hover:text-sahara-primary/80"
      >
        Today
      </Button>
    </div>
  );
}
