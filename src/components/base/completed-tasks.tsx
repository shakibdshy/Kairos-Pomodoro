import { CheckCircle2, ClipboardList } from "lucide-react";
import { useEffect, useState } from "react";
import { type CompletedTaskEntry, getCompletedTasksForPeriod } from "@/lib/db";
import { formatTotalTime } from "@/lib/session-utils";

interface CompletedTasksProps {
  startDate?: string;
  endDate?: string;
}

export function CompletedTasks({ startDate, endDate }: CompletedTasksProps) {
  const [tasks, setTasks] = useState<CompletedTaskEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Changing the range replaces this effect while the previous request may
    // still be in flight. Without this guard the stale response can overwrite
    // the current range's data, and its `finally` can clear `loading` while the
    // newer request is still running.
    let obsolete = false;
    setLoading(true);
    getCompletedTasksForPeriod(startDate, endDate)
      .then((rows) => {
        if (!obsolete) setTasks(rows);
      })
      .catch(() => {
        if (!obsolete) setTasks([]);
      })
      .finally(() => {
        if (!obsolete) setLoading(false);
      });
    return () => {
      obsolete = true;
    };
  }, [startDate, endDate]);

  if (loading) {
    return (
      <div className="bg-sahara-surface border border-sahara-border/20 rounded-xl md:rounded-2xl p-4 md:p-5">
        <p className="text-sm text-sahara-text-muted">Loading…</p>
      </div>
    );
  }

  return (
    <div className="bg-sahara-surface border border-sahara-border/20 rounded-xl md:rounded-2xl p-4 md:p-5">
      {tasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 gap-2">
          <ClipboardList className="size-8 text-sahara-text-muted/40" />
          <p className="text-sm text-sahara-text-muted text-center">
            No tasks in this period
          </p>
          <p className="text-sm text-sahara-text-muted/60">
            Tasks linked to focus sessions will appear here
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => {
            const progress =
              task.estimated_pomos > 0
                ? Math.min(
                    Math.round(
                      (task.completed_pomos / task.estimated_pomos) * 100,
                    ),
                    100,
                  )
                : 0;

            return (
              <div
                key={task.task_id}
                className="group flex items-center gap-3 md:gap-4 bg-sahara-bg/30 border border-sahara-border/10 rounded-xl p-3 md:p-4 hover:border-sahara-border/25 transition-all"
              >
                <div className="size-9 md:w-10 md:h-10 rounded-lg bg-sahara-primary-light/60 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="size-5 text-sahara-primary" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-sm font-semibold text-sahara-text truncate">
                      {task.task_name}
                    </p>
                    {task.category_name && (
                      <div className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-sahara-border/20 bg-sahara-surface shrink-0">
                        <span
                          className="size-2 rounded-full"
                          style={{
                            backgroundColor: task.category_color ?? "#94a3b8",
                          }}
                        />
                        <span
                          className="text-xs font-bold"
                          style={{ color: task.category_color ?? "#94a3b8" }}
                        >
                          {task.category_name}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2 bg-sahara-bg/60 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sahara-primary transition-all duration-500 ease-out"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <span className="text-xs font-bold text-sahara-text-muted tabular-nums shrink-0">
                      {task.completed_pomos}/{task.estimated_pomos}
                    </span>
                  </div>
                </div>

                <div className="shrink-0 text-right ml-2">
                  <p className="text-sm font-bold text-sahara-text-secondary tabular-nums">
                    {formatTotalTime(task.total_seconds)}
                  </p>
                  <p className="text-sm font-bold text-sahara-text-muted uppercase tracking-wider">
                    {task.session_count}
                    {task.session_count === 1 ? " session" : " sessions"}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
