import { useTaskStore } from "@/features/tasks/use-task-store";
import { useTimerStore } from "@/features/timer/use-timer-store";

export function FullscreenTaskLabel() {
  const activeTaskId = useTimerStore((s) => s.activeTaskId);
  const selectedCategory = useTimerStore((s) => s.selectedCategory);
  const tasks = useTaskStore((s) => s.tasks);
  const activeTask = tasks.find((t) => t.id === activeTaskId);

  if (!activeTask && !selectedCategory) return null;

  return (
    <div className="flex max-w-full max-sm:max-w-[calc(100vw-8rem)] items-center gap-3 text-sm md:text-base text-sahara-text-secondary">
      {activeTask && (
        <span className="truncate font-medium">{activeTask.name}</span>
      )}
      {activeTask && selectedCategory && (
        <span className="text-sahara-border">--</span>
      )}
      {selectedCategory && (
        <span className="inline-flex items-center rounded-full bg-sahara-primary-light px-3 py-1 text-xs md:text-sm font-semibold tracking-wider text-sahara-primary uppercase">
          {selectedCategory.name}
        </span>
      )}
    </div>
  );
}
