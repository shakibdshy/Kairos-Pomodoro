import { Loader2, Plus } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { CalendarGrid } from "@/components/base/calendar-grid";
import { CalendarWeekNav } from "@/components/base/calendar-week-nav";
import { CalendarWeekStats } from "@/components/base/calendar-week-stats";
import { TimeBlockDetailsModal } from "@/components/base/time-block-details-modal";
import { TimeBlockForm } from "@/components/base/time-block-form";
import { Button } from "@/components/ui/button";
import { reconcileAchievements } from "@/features/achievements/achievement-service";
import { useAchievementStore } from "@/features/achievements/use-achievement-store";
import { useTimerStore } from "@/features/timer/use-timer-store";
import {
  addLoggedSession,
  addTimeBlock,
  deleteSession,
  deleteTimeBlock,
  getWeekSessions,
  getWeekSummary,
  getWeekTimeBlocks,
  type TimeBlockInput,
  type TimeBlockWithMeta,
  updateLoggedSession,
  updateTimeBlock,
  validateRange,
  type WeekSession,
  type WeekSummary,
  withSerializedWrite,
} from "@/lib/db";

const START_HOUR = 6;
const END_HOUR = 22;

const EMPTY_SUMMARY: WeekSummary = {
  total_seconds: 0,
  total_sessions: 0,
  work_sessions: 0,
  break_sessions: 0,
  avg_daily_seconds: 0,
  peak_day: null,
  peak_day_seconds: 0,
};

function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function getWeekDates(monday: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    return d;
  });
}

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface CalendarData {
  sessions: WeekSession[];
  summary: WeekSummary;
  timeBlocks: TimeBlockWithMeta[];
}

const CALENDAR_INIT: CalendarData = {
  sessions: [],
  summary: EMPTY_SUMMARY,
  timeBlocks: [],
};

type CalendarAction =
  | {
      type: "LOADED";
      sessions: WeekSession[];
      summary: WeekSummary;
      timeBlocks: TimeBlockWithMeta[];
    }
  | { type: "ERROR" };

function calendarReducer(
  _state: CalendarData,
  action: CalendarAction,
): CalendarData {
  switch (action.type) {
    case "LOADED":
      return {
        sessions: action.sessions,
        summary: action.summary,
        timeBlocks: action.timeBlocks,
      };
    case "ERROR":
      return { sessions: [], summary: EMPTY_SUMMARY, timeBlocks: [] };
  }
}

export function CalendarDashboard() {
  const [weekOffset, setWeekOffset] = useState(0);
  const [data, dispatch] = useReducer(calendarReducer, CALENDAR_INIT);
  const loadingRef = useRef(true);
  const loadedRef = useRef<string | null>(null);
  // Bump to force the data-load effect to re-run (after a block CRUD op).
  const [reloadNonce, setReloadNonce] = useState(0);

  // Memoise the week window. `new Date()` produces a fresh object every render,
  // so the load effect below can only safely depend on these when they are
  // stable — otherwise the effect would re-run on every render.
  const monday = useMemo(
    () => getMonday(new Date(Date.now() + weekOffset * 7 * 86400000)),
    [weekOffset],
  );
  const sunday = useMemo(() => {
    const d = new Date(monday);
    d.setDate(d.getDate() + 6);
    return d;
  }, [monday]);
  const weekDays = getWeekDates(monday);
  const weekKey = `${toISODate(monday)}_${toISODate(sunday)}`;

  useEffect(() => {
    // `reloadNonce` is bumped to force a refetch after a block CRUD op; folding
    // it into the guard key lets a manual reload re-run even when the visible
    // week is unchanged.
    const requestKey = `${weekKey}:${reloadNonce}`;
    if (loadedRef.current === requestKey) return;
    loadedRef.current = requestKey;

    let cancelled = false;
    loadingRef.current = true;

    const startStr = toISODate(monday);
    const endStr = toISODate(sunday);

    let timeoutId: ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("timeout")), 5000);
    });

    Promise.race([
      Promise.all([
        getWeekSessions(startStr, endStr).catch(() => [] as WeekSession[]),
        getWeekSummary(startStr, endStr).catch(() => EMPTY_SUMMARY),
        getWeekTimeBlocks(startStr, endStr).catch(
          () => [] as TimeBlockWithMeta[],
        ),
      ]),
      timeout,
    ])
      .then(([sessData, summaryData, blockData]) => {
        if (!cancelled)
          dispatch({
            type: "LOADED",
            sessions: sessData,
            summary: summaryData,
            timeBlocks: blockData,
          });
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: "ERROR" });
      })
      .finally(() => {
        if (!cancelled) {
          loadingRef.current = false;
        }
      });

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [weekKey, reloadNonce, monday, sunday]);

  const handlePrev = useCallback(() => {
    loadedRef.current = null;
    setWeekOffset((o) => o - 1);
  }, []);
  const handleNext = useCallback(() => {
    loadedRef.current = null;
    setWeekOffset((o) => o + 1);
  }, []);
  const handleToday = useCallback(() => {
    loadedRef.current = null;
    setWeekOffset(0);
  }, []);

  // --- Time-blocking state & handlers ---
  const navigate = useNavigate();
  const setActiveTask = useTimerStore((s) => s.setActiveTask);
  const setSelectedCategory = useTimerStore((s) => s.setSelectedCategory);
  const setCustomIntention = useTimerStore((s) => s.setCustomIntention);

  const [formOpen, setFormOpen] = useState(false);
  const [viewingBlock, setViewingBlock] = useState<TimeBlockWithMeta | null>(
    null,
  );
  const [editingBlock, setEditingBlock] = useState<TimeBlockWithMeta | null>(
    null,
  );
  const [defaultDate, setDefaultDate] = useState<Date | null>(null);
  const [defaultHour, setDefaultHour] = useState<number | undefined>(undefined);

  const reload = useCallback(() => {
    loadedRef.current = null;
    setReloadNonce((n) => n + 1);
  }, []);

  const openCreate = useCallback((date: Date, hour: number) => {
    setEditingBlock(null);
    setDefaultDate(date);
    setDefaultHour(hour);
    setFormOpen(true);
  }, []);

  const openEdit = useCallback((block: TimeBlockWithMeta) => {
    setViewingBlock(null);
    setEditingBlock(block);
    setDefaultDate(null);
    setDefaultHour(undefined);
    setFormOpen(true);
  }, []);

  const openView = useCallback((block: TimeBlockWithMeta) => {
    setViewingBlock(block);
  }, []);

  const handleDelete = useCallback(
    async (block: TimeBlockWithMeta) => {
      await deleteTimeBlock(block.id);
      // Drop the linked session so stats (Total Focus, sessions, streaks)
      // stay consistent with the calendar.
      if (block.session_id) {
        await deleteSession(block.session_id);
      }
      reload();
    },
    [reload],
  );

  const handleDeleteFromDetails = useCallback(
    async (block: TimeBlockWithMeta) => {
      setViewingBlock(null);
      await handleDelete(block);
    },
    [handleDelete],
  );

  const handleSubmit = useCallback(
    async (input: TimeBlockInput) => {
      // A logged focus time IS a counted session: it contributes to Total
      // Focus, New Session, streaks — just like a completed countdown timer.
      const startDate = new Date(input.start_time);
      const endDate = new Date(input.end_time);
      const durationSec = Math.max(
        0,
        Math.round((endDate.getTime() - startDate.getTime()) / 1000),
      );

      // Validate up front so an invalid range never inserts an orphan session
      // that the catch blocks would then have to clean up. addTimeBlock and
      // updateTimeBlock also validate, but addLoggedSession does not.
      validateRange(input.start_time, input.end_time);
      const sessionPayload = {
        taskId: input.task_id ?? null,
        phase: "work",
        startedAt: input.start_time,
        endedAt: input.end_time,
        durationSec,
        categoryId: input.category_id ?? null,
        intention: input.title,
      };

      let committedSessionId: number | null = editingBlock?.session_id ?? null;

      if (editingBlock) {
        if (editingBlock.session_id) {
          const sessionId = editingBlock.session_id;
          await withSerializedWrite(async () => {
            await updateTimeBlock(editingBlock.id, input);
            try {
              await updateLoggedSession(sessionId, sessionPayload);
            } catch (error) {
              // Restore the block if its linked session could not be updated.
              await updateTimeBlock(editingBlock.id, {
                title: editingBlock.title,
                start_time: editingBlock.start_time,
                end_time: editingBlock.end_time,
                task_id: editingBlock.task_id,
                category_id: editingBlock.category_id,
                color: editingBlock.color,
                session_id: editingBlock.session_id,
              }).catch((restoreError) => {
                console.error(
                  "[Calendar] Failed to restore time block after session update failure:",
                  restoreError,
                );
              });
              throw error;
            }
          });
        } else {
          // Block predates the session link — create one now and attach it.
          await withSerializedWrite(async () => {
            const sid = await addLoggedSession(sessionPayload);
            try {
              await updateTimeBlock(editingBlock.id, {
                ...input,
                session_id: sid,
              });
              committedSessionId = sid;
            } catch (error) {
              await deleteSession(sid).catch((cleanupError) => {
                console.error(
                  "[Calendar] Failed to remove orphaned logged session:",
                  cleanupError,
                );
              });
              throw error;
            }
          });
        }
      } else {
        await withSerializedWrite(async () => {
          const sessionId = await addLoggedSession(sessionPayload);
          try {
            await addTimeBlock({ ...input, session_id: sessionId });
            committedSessionId = sessionId;
          } catch (error) {
            await deleteSession(sessionId).catch((cleanupError) => {
              console.error(
                "[Calendar] Failed to remove orphaned logged session:",
                cleanupError,
              );
            });
            throw error;
          }
        });
      }

      const unlocked = await reconcileAchievements(
        committedSessionId,
        true,
      ).catch((error) => {
        console.error(
          "[Calendar] Failed to reconcile achievements after save:",
          error,
        );
        return [];
      });
      useAchievementStore.getState().enqueue(unlocked);
      reload();
    },
    [editingBlock, reload],
  );

  const handleStartFocusFromBlock = useCallback(
    async (block: TimeBlockWithMeta) => {
      // Configure the timer with the block's task/category/intention, then
      // navigate to the Timer page so the user hits Start.
      if (block.task_id) {
        await setActiveTask(block.task_id);
      }
      if (block.category_id) {
        // setSelectedCategory expects a Category object; we have id/name/color on the block.
        setSelectedCategory({
          id: block.category_id,
          name: block.category_name ?? "",
          color: block.category_color ?? "#c2652a",
          created_at: "",
        });
      }
      setCustomIntention(block.title ?? null);
      navigate("/");
    },
    [setActiveTask, setSelectedCategory, setCustomIntention, navigate],
  );

  if (
    loadingRef.current &&
    data.sessions.length === 0 &&
    data.timeBlocks.length === 0
  ) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4">
        <Loader2 className="size-8 text-sahara-primary animate-spin" />
        <p className="text-xs font-semibold text-sahara-text-muted uppercase tracking-wider">
          Loading calendar…
        </p>
      </div>
    );
  }

  return (
    <div className="px-3 sm:px-6 md:px-10 py-6 md:py-8 max-w-7xl mx-auto h-full flex flex-col gap-5 md:gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <p className="text-[9px] md:text-[10px] font-bold text-sahara-text-muted uppercase tracking-[0.15em] md:tracking-[0.2em] mb-1">
            Time Distribution
          </p>
          <h1 className="font-serif text-xl md:text-3xl text-sahara-text">
            Your Weekly Timeline
          </h1>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Button
            variant="solid"
            intent="sahara"
            size="sm"
            shape="rounded-full"
            onClick={() => openCreate(new Date(), 9)}
            aria-label="Add Time"
            title="Add Time"
            className="shrink-0 gap-1.5 max-sm:size-11 max-sm:p-0 text-[10px] sm:text-xs font-bold tracking-widest uppercase"
          >
            <Plus className="size-3.5 md:size-4" />
            <span className="hidden sm:inline">Add Time</span>
          </Button>
          <CalendarWeekNav
            weekStart={monday}
            weekEnd={sunday}
            onPrev={handlePrev}
            onNext={handleNext}
            onToday={handleToday}
          />
        </div>
      </div>

      {/* Week Stats */}
      <CalendarWeekStats summary={data.summary} />

      {/* Calendar Grid */}
      <div className="flex-1 min-h-0 overflow-auto">
        <CalendarGrid
          sessions={data.sessions}
          timeBlocks={data.timeBlocks}
          weekDays={weekDays}
          startHour={START_HOUR}
          endHour={END_HOUR}
          onCreateBlock={openCreate}
          onViewBlock={openView}
          onEditBlock={openEdit}
          onDeleteBlock={handleDelete}
          onStartFocusFromBlock={handleStartFocusFromBlock}
        />
      </div>

      {/* Time block form (create / edit) */}
      <TimeBlockForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        block={editingBlock}
        defaultDate={defaultDate}
        defaultHour={defaultHour}
        onSubmit={handleSubmit}
      />

      <TimeBlockDetailsModal
        block={viewingBlock}
        open={viewingBlock !== null}
        onClose={() => setViewingBlock(null)}
        onEdit={openEdit}
        onDelete={handleDeleteFromDetails}
      />
    </div>
  );
}
