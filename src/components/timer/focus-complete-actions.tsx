import { Coffee, Flag, Pause } from "lucide-react";
import { FullscreenButton } from "@/components/timer/idle-actions";
import { Button } from "@/components/ui/button";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { useUIStore } from "@/features/ui/use-ui-store";
import { cn } from "@/lib/cn";

interface FocusCompleteActionsProps {
  isWorkPhase: boolean;
  overtimeSeconds: number;
  isFullscreenFocus: boolean;
  onStartBreak: () => void;
}

export function FocusCompleteActions({
  isWorkPhase,
  overtimeSeconds,
  isFullscreenFocus,
  onStartBreak,
}: FocusCompleteActionsProps) {
  const pause = useTimerStore((s) => s.pause);
  const endWithoutBreak = useTimerStore((s) => s.endWithoutBreak);

  return (
    // Mobile grid layout; sm:contents restores the parent flex row once the
    // `max-sm` grid placement rules stop applying at 640px.
    <div className="grid w-full grid-cols-12 items-center gap-2 sm:contents">
      <Button
        variant="solid"
        intent="emerald"
        size="md"
        shape="rounded-full"
        onClick={onStartBreak}
        className={cn(
          "gap-1.5 md:gap-2 text-[10px] md:text-xs max-sm:order-1 max-sm:min-h-11 max-sm:px-3",
          isFullscreenFocus ? "max-sm:col-span-12" : "max-sm:col-span-10",
        )}
      >
        <Coffee className="size-3.5 md:w-4 md:h-4" />
        {isWorkPhase ? "Start Break" : "Back to Work"}
      </Button>

      <Button
        variant="outline"
        intent="slate"
        size="sm"
        shape="rounded-full"
        onClick={() => endWithoutBreak()}
        className={cn(
          "gap-1 md:gap-1.5 text-[10px] max-sm:order-4 max-sm:min-h-11 max-sm:px-3",
          overtimeSeconds > 0 ? "max-sm:col-span-6" : "max-sm:col-span-12",
        )}
      >
        <Flag className="size-3.5 md:w-4 md:h-4" />
        End Session
      </Button>

      <div className="h-6 md:h-8 w-px bg-sahara-border/20 mx-0.5 md:mx-1 hidden sm:block" />

      {overtimeSeconds > 0 && (
        <Button
          variant="solid"
          intent="sahara"
          size="md"
          shape="rounded-full"
          onClick={pause}
          className="gap-1.5 md:gap-2 text-[10px] md:text-xs max-sm:order-5 max-sm:col-span-6 max-sm:min-h-11 max-sm:px-2 max-sm:text-[9px] max-sm:tracking-wide max-sm:whitespace-nowrap"
        >
          <Pause className="size-3.5 md:w-4 md:h-4 fill-current" />
          Pause Overtime
        </Button>
      )}

      <div className="h-6 md:h-8 w-px bg-sahara-border/20 mx-0.5 md:mx-1 hidden sm:block" />

      {!isFullscreenFocus && (
        <FullscreenButton
          isFullscreenFocus={isFullscreenFocus}
          onClick={() =>
            useUIStore.getState().setFullscreenFocus(!isFullscreenFocus)
          }
        />
      )}
    </div>
  );
}
