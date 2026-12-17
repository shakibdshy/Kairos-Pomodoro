import { create } from "zustand";
import type { TimerPhase, TimerStatus } from "@/features/timer/timer-types";
import { TimerEngine } from "@/features/timer/timer-engine";
import { SessionService } from "@/features/timer/session-service";
import {
  DEFAULT_WORK_SEC,
  DEFAULT_SHORT_BREAK_SEC,
  DEFAULT_LONG_BREAK_SEC,
} from "@/lib/constants";
import { getTasks, getCategory } from "@/lib/db";
import type { Category } from "@/lib/db";
import {
  getPhaseDuration,
  getPhaseDurationKey,
  determineBreakPhase,
  getNextPhase,
  focusedSeconds,
  type TimerDurations,
} from "@/features/timer/timer-helpers";
import { recordPomoCompletion } from "@/features/timer/pomo-tracker";
import {
  notifyPhaseComplete,
  notifySessionComplete,
  notifySkipped,
} from "@/features/timer/timer-notifications";
import { useSettingsStore } from "@/features/settings/use-settings-store";

interface TimerStore {
  phase: TimerPhase;
  status: TimerStatus;
  secondsRemaining: number;
  totalSeconds: number;
  completedPomos: number;
  activeTaskId: number | null;
  currentSessionId: number | null;
  /** Wall-clock moment the live session started; null while idle. Anchors the
   *  finish summary's focus window to the session's real start. */
  startedAt: number | null;
  selectedCategory: Category | null;
  /** Free-text intention for the upcoming session (overrides category name when set). */
  customIntention: string | null;
  overtimeSeconds: number;
  durations: TimerDurations;

  start: (duration?: number) => Promise<void>;
  pause: () => void;
  resume: () => void;
  skip: () => void;
  reset: () => void;
  setPhase: (phase: TimerPhase) => void;
  setActiveTask: (taskId: number | null) => Promise<void>;
  setDurations: (work: number, short: number, long: number) => void;
  setDurationForCurrentPhase: (seconds: number) => void;
  adjustDuration: (minutes: number) => void;
  finishSession: (mood?: string, notes?: string) => Promise<void>;
  abandonSession: () => Promise<void>;
  setSelectedCategory: (category: Category | null) => void;
  setCustomIntention: (intention: string | null) => void;
  confirmStartNextPhase: (mood?: string, notes?: string) => Promise<void>;
  addFiveMinutes: () => void;
  endWithoutBreak: () => Promise<void>;
}

const engine = new TimerEngine();

export const useTimerStore = create<TimerStore>((set, get) => {
  function onTimerDone() {
    const state = get();
    const durationMin = Math.round(state.totalSeconds / 60);
    notifyPhaseComplete(state.phase, durationMin);

    const settings = useSettingsStore.getState().settings;
    if (state.phase === "work" && settings.autoStartBreaks) {
      state.skip();
      return;
    }

    engine.startOvertime(0);
    set({ status: "focus_complete", secondsRemaining: 0, overtimeSeconds: 0 });
  }

  engine.setCallbacks({
    onTick: (remaining) => set({ secondsRemaining: remaining }),
    onDone: onTimerDone,
    onOvertimeTick: (overtime) => set({ overtimeSeconds: overtime }),
  });

  return {
    phase: "work",
    status: "idle",
    secondsRemaining: DEFAULT_WORK_SEC,
    totalSeconds: DEFAULT_WORK_SEC,
    completedPomos: 0,
    activeTaskId: null,
    currentSessionId: null,
    startedAt: null,
    selectedCategory: null,
    customIntention: null,
    overtimeSeconds: 0,
    durations: {
      work: DEFAULT_WORK_SEC,
      short: DEFAULT_SHORT_BREAK_SEC,
      long: DEFAULT_LONG_BREAK_SEC,
    },

    start: async (duration?: number) => {
      const state = get();
      const secs = duration ?? getPhaseDuration(state.phase, state.durations);

      let resolvedPhase = state.phase;
      if (resolvedPhase === "short_break" || resolvedPhase === "long_break") {
        resolvedPhase = determineBreakPhase(secs, state.durations);
      }

      const sessionId = await SessionService.start(
        state.activeTaskId,
        resolvedPhase,
        state.selectedCategory?.id,
        // Prefer a free-text intention when set; fall back to the category name.
        state.customIntention ?? state.selectedCategory?.name,
      );

      engine.start(secs);

      set({
        phase: resolvedPhase,
        status: "running",
        secondsRemaining: secs,
        totalSeconds: secs,
        currentSessionId: sessionId,
        startedAt: Date.now(),
        overtimeSeconds: 0,
      });
    },

    pause: () => {
      engine.pause();
      set({ status: "paused" });
    },

    resume: () => {
      engine.resume();
      set({ status: "running" });
    },

    skip: () => {
      const state = get();
      const {
        phase,
        secondsRemaining,
        activeTaskId,
        completedPomos,
        overtimeSeconds,
      } = state;

      const completed = secondsRemaining <= 0 || overtimeSeconds > 0;
      const elapsed = focusedSeconds(state);
      // Close the row this session opened. Writing a second row here is what
      // turned one skip into two sessions, and the stray row still counted
      // toward the daily score's started total.
      // Fire-and-forget by design (skip must not block on the DB write), but a
      // failed write must not surface as an unhandled rejection.
      if (state.currentSessionId) {
        void SessionService.end(
          state.currentSessionId,
          elapsed,
          completed,
        ).catch((err) => {
          console.error("[Timer] Failed to close skipped session:", err);
        });
      }

      if (completed) {
        recordPomoCompletion(phase, activeTaskId);
        notifySkipped(phase);
      }

      engine.terminate();

      const newPomos =
        phase === "work" && completed ? completedPomos + 1 : completedPomos;
      const next = getNextPhase(
        phase,
        newPomos,
        state.durations,
        useSettingsStore.getState().settings.pomosBeforeLongBreak,
        // A long break requires this skip to have completed a pomodoro.
        completed,
      );

      set({
        phase: next.phase,
        status: phase === "work" && completed ? "running" : "idle",
        secondsRemaining: next.duration,
        totalSeconds: next.duration,
        completedPomos: newPomos,
        currentSessionId: null,
        startedAt: null,
        overtimeSeconds: 0,
      });

      if (phase === "work" && completed) {
        void get().start(next.duration);
      }
    },

    reset: () => {
      const state = get();
      engine.terminate();
      // Reset discards the session, so abandon its row instead of stranding it.
      if (state.currentSessionId) {
        void SessionService.abandon(state.currentSessionId).catch((err) => {
          console.error("[Timer] Failed to abandon session on reset:", err);
        });
      }
      const duration = getPhaseDuration(state.phase, state.durations);
      set({
        status: "idle",
        secondsRemaining: duration,
        totalSeconds: duration,
        currentSessionId: null,
        startedAt: null,
        overtimeSeconds: 0,
      });
    },

    setPhase: (phase: TimerPhase) => {
      const state = get();
      engine.terminate();
      // Changing phase discards the current session; resolve its row rather
      // than letting the next start overwrite the id.
      if (state.currentSessionId) {
        void SessionService.abandon(state.currentSessionId).catch((err) => {
          console.error("[Timer] Failed to abandon session on phase change:", err);
        });
      }
      const duration = getPhaseDuration(phase, state.durations);
      set({
        phase,
        status: "idle",
        secondsRemaining: duration,
        totalSeconds: duration,
        currentSessionId: null,
        startedAt: null,
        overtimeSeconds: 0,
      });
    },

    setActiveTask: async (taskId: number | null) => {
      set({ activeTaskId: taskId });
      if (taskId) {
        try {
          const tasks = await getTasks();
          const task = tasks.find((t) => t.id === taskId);
          if (task?.category_id) {
            const category = await getCategory(task.category_id);
            set({ selectedCategory: category || null });
          } else {
            set({ selectedCategory: null });
          }
        } catch (err) {
          console.error(
            "[TimerStore] Failed to load category for task:",
            taskId,
            err,
          );
        }
      } else {
        set({ selectedCategory: null });
      }
    },

    setDurations: (work: number, short: number, long: number) => {
      const durations = { work, short, long };
      const { phase, status } = get();
      if (status === "idle") {
        const dur = getPhaseDuration(phase, durations);
        set({ durations, secondsRemaining: dur, totalSeconds: dur });
      } else {
        set({ durations });
      }
    },

    setDurationForCurrentPhase: (seconds: number) => {
      const { status, phase, durations } = get();
      if (status !== "idle") return;
      const nextDuration = Math.max(1, Math.floor(seconds));
      const key = getPhaseDurationKey(phase);
      const nextDurations = { ...durations, [key]: nextDuration };
      set({
        durations: nextDurations,
        secondsRemaining: nextDuration,
        totalSeconds: nextDuration,
      });
    },

    adjustDuration: (minutes: number) => {
      const { status, phase, durations } = get();
      const key = getPhaseDurationKey(phase);
      const deltaSec = minutes * 60;

      if (status === "idle") {
        const currentDuration = durations[key];
        const newDuration = Math.max(60, currentDuration + deltaSec);
        const newDurations = { ...durations, [key]: newDuration };
        set({
          durations: newDurations,
          secondsRemaining: newDuration,
          totalSeconds: newDuration,
        });
      } else {
        set((s) => {
          // Adjustments must never invent focused time: clamp the remaining
          // first, then rebuild the total as focused-so-far plus that
          // remaining, with no floor — a session that has focused nothing and
          // has nothing left records 0, not 1. Focused-so-far deliberately
          // excludes overtime — focusedSeconds() adds it back at finish, and
          // baking it into the total would double-count it. Progress rings
          // guard a zero total themselves.
          const focused = s.totalSeconds - s.secondsRemaining;
          const newRemaining = Math.max(0, s.secondsRemaining + deltaSec);
          return {
            totalSeconds: focused + newRemaining,
            secondsRemaining: newRemaining,
          };
        });
        if (status === "running" || status === "paused") {
          engine.addTime(deltaSec);
        }
      }
    },

    finishSession: async (mood?: string, notes?: string) => {
      const state = get();
      const { currentSessionId, activeTaskId, phase } = state;
      engine.terminate();

      if (currentSessionId) {
        await SessionService.finish(
          currentSessionId,
          focusedSeconds(state),
          mood,
          notes,
        );
        notifySessionComplete();
        recordPomoCompletion(phase, activeTaskId);
      }

      const duration = getPhaseDuration("work", state.durations);
      set({
        status: "idle",
        phase: "work",
        secondsRemaining: duration,
        totalSeconds: duration,
        currentSessionId: null,
        startedAt: null,
        completedPomos: get().completedPomos + (phase === "work" ? 1 : 0),
        overtimeSeconds: 0,
      });
    },

    abandonSession: async () => {
      const state = get();
      engine.terminate();

      if (state.currentSessionId) {
        await SessionService.abandon(state.currentSessionId);
      }

      const duration = getPhaseDuration(state.phase, state.durations);
      set({
        status: "idle",
        secondsRemaining: duration,
        totalSeconds: duration,
        currentSessionId: null,
        startedAt: null,
        overtimeSeconds: 0,
      });
    },

    setSelectedCategory: (category: Category | null) => {
      set({ selectedCategory: category });
    },

    setCustomIntention: (intention: string | null) => {
      set({ customIntention: intention });
    },

    confirmStartNextPhase: async (mood?: string, notes?: string) => {
      const state = get();
      const {
        currentSessionId,
        activeTaskId,
        phase,
      } = state;
      engine.terminate();

      if (currentSessionId) {
        await SessionService.finish(
          currentSessionId,
          focusedSeconds(state),
          mood,
          notes,
        );
        recordPomoCompletion(phase, activeTaskId);
      }

      const newPomos =
        phase === "work" ? state.completedPomos + 1 : state.completedPomos;
      const next = getNextPhase(
        state.phase,
        newPomos,
        state.durations,
        useSettingsStore.getState().settings.pomosBeforeLongBreak,
      );

      set({
        phase: next.phase,
        status: "idle",
        secondsRemaining: next.duration,
        totalSeconds: next.duration,
        completedPomos: newPomos,
        currentSessionId: null,
        startedAt: null,
        overtimeSeconds: 0,
      });

      void get().start(next.duration);
    },

    addFiveMinutes: () => {
      const state = get();
      const { overtimeSeconds } = state;

      if (overtimeSeconds > 0 || state.secondsRemaining <= 0) {
        engine.terminate();
        void get().start(5 * 60);
      } else {
        const addedSec = 5 * 60;
        engine.addTime(addedSec);
        set((s) => ({
          totalSeconds: s.totalSeconds + addedSec,
          secondsRemaining: s.secondsRemaining + addedSec,
        }));
      }
    },

    endWithoutBreak: async () => {
      const state = get();
      const { currentSessionId, activeTaskId, phase } = state;
      engine.terminate();

      if (currentSessionId) {
        await SessionService.finish(
          currentSessionId,
          focusedSeconds(state),
        );
        recordPomoCompletion(phase, activeTaskId);
      }

      const duration = getPhaseDuration("work", state.durations);
      set({
        phase: "work",
        status: "idle",
        secondsRemaining: duration,
        totalSeconds: duration,
        currentSessionId: null,
        startedAt: null,
        completedPomos: get().completedPomos + (phase === "work" ? 1 : 0),
        overtimeSeconds: 0,
      });
    },
  };
});
