import { CheckCircle2, Pause, Play, RotateCcw, XCircle } from "lucide-react";
import { FullscreenButton } from "@/components/timer/idle-actions";
import { Button } from "@/components/ui/button";
import type { TimerStatus } from "@/features/timer/timer-types";
import { useTimerStore } from "@/features/timer/use-timer-store";
import { useUIStore } from "@/features/ui/use-ui-store";
import { cn } from "@/lib/cn";

interface RunningActionsProps {
  status: TimerStatus;
  isFullscreenFocus: boolean;
  onFinish: () => void;
  onAbandon: () => void;
}

export function RunningActions({
  status,
  isFullscreenFocus,
  onFinish,
  onAbandon,
}: RunningActionsProps) {
  const pause = useTimerStore((s) => s.pause);
  const resume = useTimerStore((s) => s.resume);
  const reset = useTimerStore((s) => s.reset);

  return (
    // On phones the actions form a 12-column grid so the primary control and
    // icon buttons share row one and Finish/Abandon always share row two —
    // including in Focus Mode where the fullscreen toggle is hidden.
    // `sm:contents` restores the parent's flex-wrap row as soon as the
    // `max-sm` grid placement rules stop applying at 640px.
    <div className="grid w-full grid-cols-12 items-center gap-2 sm:contents">
      {status === "running" ? (
        <Button
          variant="solid"
          intent="sahara"
          size="md"
          shape="rounded-full"
          onClick={pause}
          className={cn(
            "gap-1.5 md:gap-2 text-[10px] md:text-xs max-sm:order-1 max-sm:min-h-11",
            isFullscreenFocus ? "max-sm:col-span-10" : "max-sm:col-span-8",
          )}
        >
          <Pause className="size-3.5 md:w-4 md:h-4 fill-current" />
          PAUSE
        </Button>
      ) : (
        <Button
          variant="solid"
          intent="sahara"
          size="md"
          shape="rounded-full"
          onClick={resume}
          className={cn(
            "gap-1.5 md:gap-2 text-[10px] md:text-xs max-sm:order-1 max-sm:min-h-11",
            isFullscreenFocus ? "max-sm:col-span-10" : "max-sm:col-span-8",
          )}
        >
          <Play className="size-3.5 md:w-4 md:h-4 fill-current ml-0.5" />
          RESUME
        </Button>
      )}

      <Separator />

      <Button
        variant="outline"
        intent="green"
        size="sm"
        shape="rounded-full"
        onClick={onFinish}
        className="gap-1 md:gap-1.5 text-[10px] max-sm:order-4 max-sm:col-span-6 max-sm:min-h-11 max-sm:px-3"
      >
        <CheckCircle2 className="size-3.5 md:w-4 md:h-4" />
        Finish
      </Button>

      <Button
        variant="outline"
        intent="red"
        size="sm"
        shape="rounded-full"
        onClick={onAbandon}
        className="gap-1 md:gap-1.5 text-[10px] max-sm:order-5 max-sm:col-span-6 max-sm:min-h-11 max-sm:px-3"
      >
        <XCircle className="size-3.5 md:w-4 md:h-4" />
        Abandon
      </Button>

      <Separator />

      <Button
        variant="outline"
        size="icon"
        intent="default"
        shape="rounded-full"
        aria-label="Reset"
        onClick={reset}
        className="border-sahara-border/30 text-sahara-text-secondary p-2 md:p-3 max-sm:order-2 max-sm:col-span-2 max-sm:min-h-11 max-sm:min-w-11 max-sm:p-0"
      >
        <RotateCcw className="size-3.5 md:w-4 md:h-4" />
      </Button>

      <Separator />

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

function Separator() {
  return (
    <div className="h-6 md:h-8 w-px bg-sahara-border/20 mx-0.5 md:mx-1 hidden sm:block" />
  );
}
