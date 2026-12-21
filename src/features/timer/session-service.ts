import type { AchievementDisplay } from "@/features/achievements/achievement-catalog";
import { reconcileAchievements } from "@/features/achievements/achievement-service";
import { useAchievementStore } from "@/features/achievements/use-achievement-store";
import {
  addLoggedSession,
  abandonSession as dbAbandonSession,
  closeSession as dbCloseSession,
  finishSession as dbFinishSession,
  startSession as dbStartSession,
} from "@/lib/db";

/** Reconcile achievements, surfacing failures as errors instead of silently
 *  swallowing them. Matches the logging in use-achievement-store.loadPending. */
async function safeReconcile(
  triggerSessionId: number | null,
): Promise<AchievementDisplay[]> {
  try {
    return await reconcileAchievements(triggerSessionId, true);
  } catch (error) {
    console.error("[Timer] Failed to reconcile achievements:", error);
    return [];
  }
}

export const SessionService = {
  async start(
    activeTaskId: number | null,
    phase: string,
    categoryId?: number | null,
    intention?: string | null,
  ): Promise<number> {
    return dbStartSession(activeTaskId, phase, categoryId, intention);
  },

  async finish(
    sessionId: number,
    durationSec: number,
    mood?: string,
    notes?: string,
    endedAtMs?: number,
  ): Promise<void> {
    // Keep the arity unchanged when no explicit end moment is passed, so
    // existing callers and their mocks observe the same call shape as before.
    if (endedAtMs === undefined) {
      await dbFinishSession(sessionId, durationSec, mood, notes);
    } else {
      await dbFinishSession(sessionId, durationSec, mood, notes, endedAtMs);
    }
    const unlocked = await safeReconcile(sessionId);
    useAchievementStore.getState().enqueue(unlocked);
  },

  async abandon(sessionId: number): Promise<void> {
    await dbAbandonSession(sessionId);
  },

  /**
   * Close the session this timer opened, keeping the focused time it accrued.
   * Used when a phase is skipped: the countdown may not have finished, so the
   * session is recorded as started but not completed on the same row.
   */
  async end(
    sessionId: number,
    durationSec: number,
    completed: boolean,
  ): Promise<void> {
    await dbCloseSession(sessionId, durationSec, completed);
  },

  async recordLoggedSession(input: {
    taskId: number | null;
    phase: string;
    startedAt: string;
    endedAt: string;
    durationSec: number;
    categoryId?: number | null;
    intention?: string | null;
  }): Promise<number> {
    const sessionId = await addLoggedSession(input);
    const unlocked = await safeReconcile(sessionId);
    useAchievementStore.getState().enqueue(unlocked);
    return sessionId;
  },
};
