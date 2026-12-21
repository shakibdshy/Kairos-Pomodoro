import { create } from "zustand";
import { useSettingsStore } from "@/features/settings/use-settings-store";
import {
  cancelPhaseEnd,
  schedulePhaseEnd,
} from "@/features/timer/deadline-scheduler";
import {
  clearLiveTimerSnapshot,
  type LiveTimerSnapshot,
  persistLiveTimerSnapshot,
} from "@/features/timer/live-timer-snapshot";
import { recordPomoCompletion } from "@/features/timer/pomo-tracker";
import { SessionService } from "@/features/timer/session-service";
import { TimerEngine } from "@/features/timer/timer-engine";
import {
  determineBreakPhase,
  focusedSeconds,
  getNextPhase,
  getPhaseDuration,
  getPhaseDurationKey,
  type TimerDurations,
} from "@/features/timer/timer-helpers";
import {
  notifyPhaseComplete,
  notifySessionComplete,
  notifySkipped,
} from "@/features/timer/timer-notifications";
import {
  adjustTimer,
  pauseTimer,
  reconcileTimer,
  resumeTimer,
  startTimer,
  type TimerPolicyState,
} from "@/features/timer/timer-reconciliation";
import type { TimerPhase, TimerStatus } from "@/features/timer/timer-types";
import {
  DEFAULT_LONG_BREAK_SEC,
  DEFAULT_SHORT_BREAK_SEC,
  DEFAULT_WORK_SEC,
} from "@/lib/constants";
import type { Category } from "@/lib/db";
import {
  claimSessionPomoCompletion,
  getCategory,
  getSession,
  getTasks,
} from "@/lib/db";
import { getPlatformCapabilities } from "@/lib/platform";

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
  /** Absolute wall-clock deadline while running on the Android deadline timer. */
  deadlineAt: number | null;
  /** Wall-clock moment overtime began (the deadline that just passed). */
  overtimeAnchorAt: number | null;
  /** Last moment the timer state was observed on the wall clock. */
  lastObservedAt: number | null;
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
  /**
   * Arm the deadline alarm for the live phase again. Used after the user
   * grants notification permission from the pre-prompt or Settings: the first
   * scheduling attempt ran before permission existed, so it silently skipped.
   */
  armCurrentDeadline: () => void;
  reconcile: (options?: { now?: number; foreground?: boolean }) => void;
  /**
   * Rebuild the timer from a persisted live snapshot after an Android process
   * death. A running snapshot before its deadline resumes the countdown; one
   * whose deadline passed is finished and recorded exactly once at the
   * original deadline; paused and overtime snapshots restore their frozen
   * state. `keepLiveSessionId` on the result tells the stale-row sweep which
   * row is still owned by a live timer.
   */
  restoreLiveTimer: (
    snapshot: LiveTimerSnapshot,
    options?: { now?: number },
  ) => Promise<void>;
}

const engine = new TimerEngine();

let hiddenAt: number | null = null;
let visibleAt: number | null = null;

function isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" && document.visibilityState === "hidden"
  );
}

/**
 * Was the deadline crossed while the app was backgrounded? Used on Android so
 * an auto-start break only advances when completion was observed in the
 * foreground; a late wake-up after a background completion must wait.
 */
function completionWasForeground(
  deadlineAt: number | null,
  now: number,
): boolean {
  if (isDocumentHidden()) return false;
  if (hiddenAt !== null) {
    const end = visibleAt ?? now;
    if (deadlineAt !== null && deadlineAt >= hiddenAt && deadlineAt <= end) {
      return false;
    }
  }
  return true;
}

export const useTimerStore = create<TimerStore>((set, get) => {
  function toPolicy(state: TimerStore): TimerPolicyState {
    return {
      phase: state.phase,
      status: state.status,
      secondsRemaining: state.secondsRemaining,
      totalSeconds: state.totalSeconds,
      deadlineAt: state.deadlineAt,
      overtimeSeconds: state.overtimeSeconds,
      overtimeAnchorAt: state.overtimeAnchorAt,
      lastObservedAt: state.lastObservedAt ?? Date.now(),
    };
  }

  function applyPolicyFields(policy: TimerPolicyState) {
    set({
      status: policy.status,
      secondsRemaining: policy.secondsRemaining,
      totalSeconds: policy.totalSeconds,
      overtimeSeconds: policy.overtimeSeconds,
      deadlineAt: policy.deadlineAt,
      overtimeAnchorAt: policy.overtimeAnchorAt,
      lastObservedAt: policy.lastObservedAt,
    });
  }

  /**
   * Persist the live snapshot after a state transition. Only Android writes
   * one: desktop unclean exits stay unrecoverable by design, so the stale-row
   * sweep keeps dropping their rows.
   */
  function persistSnapshot() {
    if (!getPlatformCapabilities().usesDeadlineTimer) return;
    const state = get();
    if (state.currentSessionId === null || state.startedAt === null) return;
    if (
      state.status !== "running" &&
      state.status !== "paused" &&
      state.status !== "focus_complete"
    ) {
      return;
    }
    void persistLiveTimerSnapshot({
      version: 1,
      sessionId: state.currentSessionId,
      phase: state.phase,
      status: state.status,
      totalSeconds: state.totalSeconds,
      secondsRemaining: state.secondsRemaining,
      deadlineAt: state.deadlineAt,
      startedAt: state.startedAt,
      overtimeSeconds: state.overtimeSeconds,
      overtimeAnchorAt: state.overtimeAnchorAt,
      activeTaskId: state.activeTaskId,
      categoryId: state.selectedCategory?.id ?? null,
      customIntention: state.customIntention,
      completedPomos: state.completedPomos,
      savedAt: Date.now(),
    });
  }

  /** Queue a snapshot removal — every exit path that resolves the live session
   *  calls this so a killed process never restores a finished session. */
  function clearSnapshot() {
    if (!getPlatformCapabilities().usesDeadlineTimer) return;
    void clearLiveTimerSnapshot();
  }

  /** Arm the deadline notification for the live phase (Android only; other
   *  platforms notify directly when the worker observes completion). */
  function scheduleDeadline(
    deadlineAt: number | null,
    phase: TimerPhase,
    durationMinutes: number,
  ) {
    if (deadlineAt === null) return;
    void schedulePhaseEnd(deadlineAt, phase, durationMinutes);
  }

  /** Drop the pending deadline alarm and any already-fired tray alert. */
  function cancelDeadline() {
    void cancelPhaseEnd();
  }

  /**
   * Enter overtime from a policy result. Shared by Pause and the adjustment
   * actions, which can cross the deadline during their reconcile step.
   */
  function applyCompletion(policy: TimerPolicyState) {
    const state = get();
    notifyPhaseComplete(state.phase, Math.round(state.totalSeconds / 60), {
      systemNotification: !getPlatformCapabilities().usesDeadlineTimer,
    });
    engine.terminate();
    applyPolicyFields(policy);
    engine.startOvertime(policy.overtimeSeconds, { usesDeadlineTimer: true });
    persistSnapshot();
  }

  /**
   * Advance to the next phase after a completed session. A user-driven Skip
   * closes the row, cancels the armed deadline alarm and sends the skipped
   * notification; an automatic auto-start transition keeps the completion
   * alert intact and stays silent (the chime and the armed alarm already
   * carried it).
   */
  function advancePhase(options: { userInitiated: boolean }) {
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
      void SessionService.end(state.currentSessionId, elapsed, completed).catch(
        (err) => {
          console.error("[Timer] Failed to close skipped session:", err);
        },
      );
    }

    if (completed) {
      recordPomoCompletion(phase, activeTaskId);
      if (options.userInitiated) notifySkipped(phase);
    }

    engine.terminate();
    if (options.userInitiated) {
      // The phase ends here: drop the snapshot and the deadline alarm before
      // the (possibly async) next start persists its own, so the queues keep
      // the right order. Automatic advancement leaves the alarm alone so the
      // completed phase's deadline alert still stands.
      clearSnapshot();
      cancelDeadline();
    } else {
      clearSnapshot();
    }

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
      deadlineAt: null,
      overtimeAnchorAt: null,
      lastObservedAt: null,
    });

    if (phase === "work" && completed) {
      void get().start(next.duration);
    }
  }

  /**
   * Reconcile the live Android timer against the wall clock. Safe to call when
   * hidden/visible and on worker ticks; desktop ignores it and keeps worker
   * suspend-gap semantics.
   */
  function reconcileInternal(now: number, foreground: boolean) {
    if (!getPlatformCapabilities().usesDeadlineTimer) return;
    const state = get();
    if (state.status !== "running" && state.status !== "focus_complete") return;

    const settings = useSettingsStore.getState().settings;
    const result = reconcileTimer(toPolicy(state), now, {
      usesDeadlineTimer: true,
      foreground,
      autoStartBreaks: settings.autoStartBreaks,
    });

    if (result.transition === "none") {
      set({
        secondsRemaining: result.state.secondsRemaining,
        deadlineAt: result.state.deadlineAt,
        lastObservedAt: result.state.lastObservedAt,
      });
      persistSnapshot();
      return;
    }

    if (result.transition === "completed") {
      // On Android the armed alarm IS the deadline alert — it fires ~1.5s
      // after this moment whether the process is foreground, backgrounded,
      // or killed — so completion cancels nothing and sends no second system
      // notification. In the foreground the user is watching: chime only.
      // Desktop has no scheduled alarm and keeps the immediate notification.
      notifyPhaseComplete(state.phase, Math.round(state.totalSeconds / 60), {
        systemNotification: !getPlatformCapabilities().usesDeadlineTimer,
      });
      engine.terminate();
      applyPolicyFields(result.state);
      if (result.autoStartBreak) {
        advancePhase({ userInitiated: false });
        return;
      }
      engine.startOvertime(result.state.overtimeSeconds, {
        usesDeadlineTimer: true,
      });
      // The deadline was reached while live: keep the snapshot current so a
      // process death during overtime still restores the overtime anchor.
      persistSnapshot();
      return;
    }

    set({
      overtimeSeconds: result.state.overtimeSeconds,
      overtimeAnchorAt: result.state.overtimeAnchorAt,
      lastObservedAt: result.state.lastObservedAt,
    });
    persistSnapshot();
  }

  function onTimerDone() {
    const state = get();
    const settings = useSettingsStore.getState().settings;
    if (getPlatformCapabilities().usesDeadlineTimer) {
      const now = Date.now();
      reconcileInternal(now, completionWasForeground(state.deadlineAt, now));
      return;
    }

    const durationMin = Math.round(state.totalSeconds / 60);
    notifyPhaseComplete(state.phase, durationMin);

    if (state.phase === "work" && settings.autoStartBreaks) {
      state.skip();
      return;
    }

    engine.startOvertime(0);
    set({ status: "focus_complete", secondsRemaining: 0, overtimeSeconds: 0 });
  }

  engine.setCallbacks({
    onTick: (remaining) => {
      if (getPlatformCapabilities().usesDeadlineTimer) {
        set({ secondsRemaining: remaining, lastObservedAt: Date.now() });
        return;
      }
      set({ secondsRemaining: remaining });
    },
    onDone: onTimerDone,
    onOvertimeTick: (overtime) => {
      if (getPlatformCapabilities().usesDeadlineTimer) {
        set({ overtimeSeconds: overtime, lastObservedAt: Date.now() });
        return;
      }
      set({ overtimeSeconds: overtime });
    },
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
    deadlineAt: null,
    overtimeAnchorAt: null,
    lastObservedAt: null,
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

      const now = Date.now();
      const usesDeadlineTimer = getPlatformCapabilities().usesDeadlineTimer;
      engine.start(secs, { usesDeadlineTimer });
      const initial = startTimer({
        phase: resolvedPhase,
        seconds: secs,
        now,
        usesDeadlineTimer,
      });

      set({
        phase: resolvedPhase,
        status: "running",
        secondsRemaining: secs,
        totalSeconds: secs,
        currentSessionId: sessionId,
        startedAt: now,
        overtimeSeconds: 0,
        deadlineAt: initial.deadlineAt,
        overtimeAnchorAt: null,
        lastObservedAt: now,
      });
      persistSnapshot();
      scheduleDeadline(
        initial.deadlineAt,
        resolvedPhase,
        Math.round(secs / 60),
      );
    },

    pause: () => {
      const state = get();
      const usesDeadlineTimer = getPlatformCapabilities().usesDeadlineTimer;
      if (!usesDeadlineTimer) {
        engine.pause();
        set({ status: "paused" });
        return;
      }
      const now = Date.now();
      const policy = pauseTimer(toPolicy(state), now, {
        usesDeadlineTimer: true,
      });
      // The deadline may have passed before the pause landed; treat that as
      // completion (overtime) rather than freezing a finished phase.
      if (state.status === "running" && policy.status === "focus_complete") {
        applyCompletion(policy);
        return;
      }
      engine.pause();
      applyPolicyFields(policy);
      persistSnapshot();
      // Paused time never elapses, so the deadline alarm has nothing to
      // fire for until Resume re-arms it.
      cancelDeadline();
    },

    resume: () => {
      const state = get();
      const usesDeadlineTimer = getPlatformCapabilities().usesDeadlineTimer;
      if (
        usesDeadlineTimer &&
        (state.status === "paused" || state.status === "running")
      ) {
        const now = Date.now();
        const policy = resumeTimer(toPolicy(state), now, {
          usesDeadlineTimer: true,
        });
        applyPolicyFields(policy);
        // Recreate the worker from the authoritative policy remaining and
        // deadline. A paused session restored after process death has no
        // worker at all, and an existing worker can hold a different deadline
        // than the policy after a pause/resume boundary.
        engine.start(policy.secondsRemaining, {
          usesDeadlineTimer: true,
          deadlineAt: policy.deadlineAt ?? undefined,
        });
        persistSnapshot();
        scheduleDeadline(
          policy.deadlineAt,
          state.phase,
          Math.round(state.totalSeconds / 60),
        );
        return;
      }
      engine.resume();
      set({ status: "running" });
    },

    skip: () => {
      advancePhase({ userInitiated: true });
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
      clearSnapshot();
      cancelDeadline();
      const duration = getPhaseDuration(state.phase, state.durations);
      set({
        status: "idle",
        secondsRemaining: duration,
        totalSeconds: duration,
        currentSessionId: null,
        startedAt: null,
        overtimeSeconds: 0,
        deadlineAt: null,
        overtimeAnchorAt: null,
        lastObservedAt: null,
      });
    },

    setPhase: (phase: TimerPhase) => {
      const state = get();
      engine.terminate();
      // Changing phase discards the current session; resolve its row rather
      // than letting the next start overwrite the id.
      if (state.currentSessionId) {
        void SessionService.abandon(state.currentSessionId).catch((err) => {
          console.error(
            "[Timer] Failed to abandon session on phase change:",
            err,
          );
        });
      }
      clearSnapshot();
      cancelDeadline();
      const duration = getPhaseDuration(phase, state.durations);
      set({
        phase,
        status: "idle",
        secondsRemaining: duration,
        totalSeconds: duration,
        currentSessionId: null,
        startedAt: null,
        overtimeSeconds: 0,
        deadlineAt: null,
        overtimeAnchorAt: null,
        lastObservedAt: null,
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
        if (getPlatformCapabilities().usesDeadlineTimer) {
          const now = Date.now();
          const current = get();
          const policy = adjustTimer(toPolicy(current), deltaSec, now, {
            usesDeadlineTimer: true,
          });
          // A negative adjustment can cross the deadline; enter overtime
          // instead of issuing more countdown commands to a finished phase.
          if (
            current.status === "running" &&
            policy.status === "focus_complete"
          ) {
            applyCompletion(policy);
            return;
          }
          applyPolicyFields(policy);
          persistSnapshot();
          // A running adjustment moves the deadline, so the worker and the
          // alarm move with it; while paused there is nothing to fire for.
          if (policy.status === "running" && policy.deadlineAt !== null) {
            engine.setDeadline(policy.deadlineAt);
            scheduleDeadline(
              policy.deadlineAt,
              policy.phase,
              Math.round(policy.totalSeconds / 60),
            );
          } else {
            cancelDeadline();
          }
          return;
        }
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
        // Only drop recovery state once the finish write has committed; a
        // failed write keeps the snapshot and row so the next launch retries.
        clearSnapshot();
        cancelDeadline();
        notifySessionComplete();
        recordPomoCompletion(phase, activeTaskId);
      } else {
        clearSnapshot();
        cancelDeadline();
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
        deadlineAt: null,
        overtimeAnchorAt: null,
        lastObservedAt: null,
      });
    },

    abandonSession: async () => {
      const state = get();
      engine.terminate();
      clearSnapshot();
      cancelDeadline();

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
        deadlineAt: null,
        overtimeAnchorAt: null,
        lastObservedAt: null,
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
      const { currentSessionId, activeTaskId, phase } = state;
      engine.terminate();

      if (currentSessionId) {
        await SessionService.finish(
          currentSessionId,
          focusedSeconds(state),
          mood,
          notes,
        );
        clearSnapshot();
        cancelDeadline();
        recordPomoCompletion(phase, activeTaskId);
      } else {
        clearSnapshot();
        cancelDeadline();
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
        deadlineAt: null,
        overtimeAnchorAt: null,
        lastObservedAt: null,
      });

      void get().start(next.duration);
    },

    addFiveMinutes: () => {
      const state = get();
      const { overtimeSeconds } = state;

      if (overtimeSeconds > 0 || state.secondsRemaining <= 0) {
        engine.terminate();
        void get().start(5 * 60);
        return;
      }
      const addedSec = 5 * 60;
      if (getPlatformCapabilities().usesDeadlineTimer) {
        const now = Date.now();
        const current = get();
        const policy = adjustTimer(toPolicy(current), addedSec, now, {
          usesDeadlineTimer: true,
        });
        if (
          current.status === "running" &&
          policy.status === "focus_complete"
        ) {
          applyCompletion(policy);
          return;
        }
        applyPolicyFields(policy);
        persistSnapshot();
        if (policy.status === "running" && policy.deadlineAt !== null) {
          engine.setDeadline(policy.deadlineAt);
          scheduleDeadline(
            policy.deadlineAt,
            policy.phase,
            Math.round(policy.totalSeconds / 60),
          );
        } else {
          cancelDeadline();
        }
        return;
      }
      engine.addTime(addedSec);
      set((s) => ({
        totalSeconds: s.totalSeconds + addedSec,
        secondsRemaining: s.secondsRemaining + addedSec,
      }));
    },

    endWithoutBreak: async () => {
      const state = get();
      const { currentSessionId, activeTaskId, phase } = state;
      engine.terminate();

      if (currentSessionId) {
        await SessionService.finish(currentSessionId, focusedSeconds(state));
        clearSnapshot();
        cancelDeadline();
        recordPomoCompletion(phase, activeTaskId);
      } else {
        clearSnapshot();
        cancelDeadline();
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
        deadlineAt: null,
        overtimeAnchorAt: null,
        lastObservedAt: null,
      });
    },

    restoreLiveTimer: async (snapshot, options) => {
      const now = options?.now ?? Date.now();

      let category: Category | null = null;
      if (snapshot.categoryId !== null) {
        try {
          category = await getCategory(snapshot.categoryId);
        } catch (err) {
          console.error(
            "[Timer] Failed to load restored category:",
            snapshot.categoryId,
            err,
          );
        }
      }

      const restored = {
        phase: snapshot.phase,
        totalSeconds: snapshot.totalSeconds,
        completedPomos: snapshot.completedPomos,
        activeTaskId: snapshot.activeTaskId,
        currentSessionId: snapshot.sessionId,
        startedAt: snapshot.startedAt,
        selectedCategory: category,
        customIntention: snapshot.customIntention,
        lastObservedAt: now,
      };

      engine.terminate();

      if (snapshot.status === "paused") {
        // Paused time never elapses, so the frozen remaining is still exact.
        set({
          ...restored,
          status: "paused",
          secondsRemaining: snapshot.secondsRemaining,
          deadlineAt: null,
          overtimeSeconds: snapshot.overtimeSeconds,
          overtimeAnchorAt: null,
        });
        persistSnapshot();
        // Whatever alarm the dead process armed must not fire mid-pause.
        cancelDeadline();
        return;
      }

      if (snapshot.status === "focus_complete") {
        // Overtime keeps accruing on the wall clock (ADR-0003), so the anchor
        // from the snapshot reconstructs the overtime the dead process missed.
        const anchor = snapshot.overtimeAnchorAt ?? snapshot.deadlineAt ?? now;
        const overtimeSeconds = Math.max(
          snapshot.overtimeSeconds,
          Math.max(0, Math.floor((now - anchor) / 1000)),
        );
        set({
          ...restored,
          status: "focus_complete",
          secondsRemaining: 0,
          deadlineAt: null,
          overtimeSeconds,
          overtimeAnchorAt: anchor,
        });
        engine.startOvertime(overtimeSeconds, { usesDeadlineTimer: true });
        persistSnapshot();
        // No cancel here: the alarm already fired at the deadline while the
        // process was dead, and that tray alert is still true and useful
        // until the user resolves the session.
        return;
      }

      const deadlineAt = snapshot.deadlineAt;
      if (deadlineAt !== null && now < deadlineAt) {
        // Still running: pick the countdown back up at the original deadline.
        const remaining = Math.max(1, Math.ceil((deadlineAt - now) / 1000));
        set({
          ...restored,
          status: "running",
          secondsRemaining: remaining,
          deadlineAt,
          overtimeSeconds: 0,
          overtimeAnchorAt: null,
        });
        engine.start(remaining, { usesDeadlineTimer: true, deadlineAt });
        persistSnapshot();
        // The alarm armed by the dead process may have died with it; arm a
        // fresh one against the same original deadline.
        scheduleDeadline(
          deadlineAt,
          snapshot.phase,
          Math.round(snapshot.totalSeconds / 60),
        );
        return;
      }

      // The deadline passed while the process was dead: finish the session
      // exactly once, recorded against its original deadline with deadline-
      // based focused time. The row check makes a crash between the finish
      // and the snapshot clear a no-op on the next launch instead of a
      // double record.
      const endedAtMs = deadlineAt ?? now;
      try {
        const existing = await getSession(snapshot.sessionId);
        if (!existing) {
          // No row to finish (data wipe or an earlier sweep): nothing to
          // restore the timer to, so just drop the stale snapshot.
          await clearLiveTimerSnapshot();
          return;
        }
        if (existing.ended_at === null) {
          await SessionService.finish(
            snapshot.sessionId,
            Math.max(0, snapshot.totalSeconds),
            undefined,
            undefined,
            endedAtMs,
          );
        }
        // Task progress is claimed durably on the session row. A crash
        // between the finish write and this increment therefore still records
        // the pomodoro on the next launch, and a retry never double-counts.
        if (await claimSessionPomoCompletion(snapshot.sessionId)) {
          recordPomoCompletion(
            snapshot.phase,
            existing.task_id ?? snapshot.activeTaskId,
          );
        }
      } catch (err) {
        // Recording failed: leave the snapshot in place so the next launch
        // retries instead of silently losing the session.
        console.error(
          "[Timer] Failed to finalize restored session:",
          snapshot.sessionId,
          err,
        );
        throw err;
      }

      await clearLiveTimerSnapshot();
      set({
        ...restored,
        currentSessionId: null,
        status: "focus_complete",
        secondsRemaining: 0,
        deadlineAt: null,
        overtimeSeconds: 0,
        overtimeAnchorAt: endedAtMs,
      });
      // Deliberately no cancelDeadline(): this deadline passing is completion,
      // not a user exit. The armed alarm (or the tray alert it already
      // posted) is still the true completion alert for this restored session.
    },

    armCurrentDeadline: () => {
      const state = get();
      if (!getPlatformCapabilities().usesDeadlineTimer) return;
      if (state.status !== "running" || state.deadlineAt === null) return;
      scheduleDeadline(
        state.deadlineAt,
        state.phase,
        Math.round(state.totalSeconds / 60),
      );
    },

    reconcile: (options) => {
      const now = options?.now ?? Date.now();
      const foreground = options?.foreground ?? !isDocumentHidden();
      reconcileInternal(now, foreground);
    },
  };
});

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (!getPlatformCapabilities().usesDeadlineTimer) return;
    const now = Date.now();
    if (document.visibilityState === "hidden") {
      hiddenAt = now;
      visibleAt = null;
      return;
    }
    visibleAt = now;
    const state = useTimerStore.getState();
    if (state.status === "running" || state.status === "focus_complete") {
      const completedInBackground =
        state.deadlineAt !== null &&
        hiddenAt !== null &&
        state.deadlineAt >= hiddenAt &&
        state.deadlineAt <= now;
      state.reconcile({
        now,
        foreground: !completedInBackground,
      });
    }
    hiddenAt = null;
    visibleAt = null;
  });
}
