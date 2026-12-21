import type { TimerPhase } from "@/features/timer/timer-types";
import { deleteSetting, getSetting, setSetting } from "@/lib/db";

/**
 * The persisted state of a live Android timer, written while a session is
 * running/paused/in overtime and cleared when the session is resolved. A
 * process killed in the background restores from this snapshot on next launch,
 * which is what distinguishes an intentionally running session from an
 * unclean-exit row the stale sweep would otherwise delete.
 */
export interface LiveTimerSnapshot {
  version: 1;
  sessionId: number;
  phase: TimerPhase;
  status: "running" | "paused" | "focus_complete";
  /** Planned duration (may include time adjustments), not focused time. */
  totalSeconds: number;
  /** Frozen remaining while paused; whatever was left at save time otherwise. */
  secondsRemaining: number;
  /** Absolute wall-clock deadline while running; null while paused. */
  deadlineAt: number | null;
  startedAt: number;
  overtimeSeconds: number;
  overtimeAnchorAt: number | null;
  activeTaskId: number | null;
  categoryId: number | null;
  customIntention: string | null;
  completedPomos: number;
  savedAt: number;
}

const SNAPSHOT_KEY = "live_timer_snapshot";
const SNAPSHOT_VERSION = 1;

const PHASES: TimerPhase[] = ["work", "short_break", "long_break"];
const LIVE_STATUSES = ["running", "paused", "focus_complete"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isOptionalNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function isOptionalString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

/**
 * Parse and validate raw snapshot JSON. Anything malformed is reported as
 * null — a corrupt snapshot must never be trusted over the stale-row sweep,
 * so the caller falls back to existing unclean-exit behavior.
 */
export function parseLiveTimerSnapshot(
  raw: string | null,
): LiveTimerSnapshot | null {
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (parsed.version !== SNAPSHOT_VERSION) return null;

  const {
    sessionId,
    phase,
    status,
    totalSeconds,
    secondsRemaining,
    deadlineAt,
    startedAt,
    overtimeSeconds,
    overtimeAnchorAt,
    activeTaskId,
    categoryId,
    customIntention,
    completedPomos,
    savedAt,
  } = parsed;

  if (!isFiniteNumber(sessionId) || !PHASES.includes(phase as TimerPhase)) {
    return null;
  }
  if (
    !LIVE_STATUSES.includes(status as (typeof LIVE_STATUSES)[number]) ||
    !isFiniteNumber(totalSeconds) ||
    totalSeconds < 0 ||
    !isFiniteNumber(secondsRemaining) ||
    secondsRemaining < 0 ||
    !isOptionalNumber(deadlineAt) ||
    !isFiniteNumber(startedAt) ||
    !isFiniteNumber(overtimeSeconds) ||
    overtimeSeconds < 0 ||
    !isOptionalNumber(overtimeAnchorAt) ||
    !isOptionalNumber(activeTaskId) ||
    !isOptionalNumber(categoryId) ||
    !isOptionalString(customIntention) ||
    !isFiniteNumber(completedPomos) ||
    completedPomos < 0 ||
    !isFiniteNumber(savedAt)
  ) {
    return null;
  }

  // A running snapshot is anchored to its deadline; without one it cannot be
  // reconciled, and trusting it would freeze the countdown.
  if (status === "running" && !isFiniteNumber(deadlineAt)) return null;
  if (status === "paused" && deadlineAt !== null) return null;

  return {
    version: SNAPSHOT_VERSION,
    sessionId,
    phase: phase as TimerPhase,
    status: status as LiveTimerSnapshot["status"],
    totalSeconds,
    secondsRemaining,
    deadlineAt,
    startedAt,
    overtimeSeconds,
    overtimeAnchorAt,
    activeTaskId,
    categoryId,
    customIntention,
    completedPomos,
    savedAt,
  };
}

export async function loadLiveTimerSnapshot(): Promise<LiveTimerSnapshot | null> {
  return parseLiveTimerSnapshot(await getSetting(SNAPSHOT_KEY));
}

/*
 * Snapshot writes are fire-and-forget from timer transitions, so they are
 * chained: a burst of pause → resume → adjust must reach SQLite in the order
 * it happened, or a later launch could restore an earlier state.
 */
let writeChain: Promise<void> = Promise.resolve();

function enqueueWrite(operation: () => Promise<void>): Promise<void> {
  const run = writeChain.then(operation);
  // A failed write must not poison the chain — log and keep going, the same
  // policy the timer store uses for failed session writes.
  writeChain = run.catch((error) => {
    console.error("[Timer] Live timer snapshot write failed:", error);
  });
  return run;
}

export function persistLiveTimerSnapshot(
  snapshot: LiveTimerSnapshot,
): Promise<void> {
  return enqueueWrite(() => setSetting(SNAPSHOT_KEY, JSON.stringify(snapshot)));
}

export function clearLiveTimerSnapshot(): Promise<void> {
  return enqueueWrite(() => deleteSetting(SNAPSHOT_KEY));
}

/** Resolve once every queued snapshot write has reached the database. */
export function flushLiveTimerWrites(): Promise<void> {
  return writeChain;
}
