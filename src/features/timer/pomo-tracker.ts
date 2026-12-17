import { useTaskStore } from "@/features/tasks/use-task-store";
import type { TimerPhase } from "@/features/timer/timer-types";

export function recordPomoCompletion(
  phase: TimerPhase,
  activeTaskId: number | null,
) {
  if (phase === "work" && activeTaskId) {
    useTaskStore.getState().incrementPomos(activeTaskId);
  }
}
