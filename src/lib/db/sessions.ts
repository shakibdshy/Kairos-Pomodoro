import { getDb } from "./schema";
import type { Session, WeekSession, WeekSummary } from "./types";

/**
 * Format an epoch-ms moment as the local-naive SQL datetime string the rest of
 * the schema uses (`datetime('now', 'localtime')` output shape), so a restored
 * session can be stamped at its original deadline instead of launch time.
 */
export function toLocalSqlDateTime(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export async function addSession(
  taskId: number | null,
  phase: string,
  durationSec: number,
  completed: boolean,
): Promise<void> {
  const database = await getDb();
  await database.execute(
    "INSERT INTO sessions (task_id, phase, duration_sec, completed, ended_at) VALUES ($1, $2, MAX(0, $3), $4, datetime('now', 'localtime'))",
    [taskId, phase, durationSec, completed ? 1 : 0],
  );
}

/**
 * Insert a fully-specified completed session — used when logging a calendar
 * time block as focus time. Unlike addSession(), this takes explicit start/end
 * timestamps (not "now"), plus category + intention, so the logged session
 * reflects the block the user planned. Returns the new session id.
 */
export async function addLoggedSession(input: {
  taskId: number | null;
  phase: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  categoryId?: number | null;
  intention?: string | null;
}): Promise<number> {
  const connection = await getDb();
  const result = await connection.execute(
    `INSERT INTO sessions
       (task_id, phase, started_at, ended_at, duration_sec, completed, category_id, intention)
     VALUES ($1, $2, $3, $4, MAX(0, $5), 1, $6, $7)`,
    [
      input.taskId,
      input.phase,
      input.startedAt,
      input.endedAt,
      input.durationSec,
      input.categoryId ?? null,
      input.intention ?? null,
    ],
  );
  return result.lastInsertId as number;
}

/**
 * Update a logged session in place — used when the user edits the focus time
 * block that produced it, so the recorded session (and thus stats) reflect the
 * new times. Mirrors addLoggedSession()'s explicit-timestamp contract.
 */
export async function updateLoggedSession(
  sessionId: number,
  input: {
    taskId: number | null;
    startedAt: string;
    endedAt: string;
    durationSec: number;
    categoryId?: number | null;
    intention?: string | null;
  },
): Promise<void> {
  const connection = await getDb();
  await connection.execute(
    `UPDATE sessions
     SET task_id = $1,
         started_at = $2,
         ended_at = $3,
         duration_sec = MAX(0, $4),
         category_id = $5,
         intention = $6
     WHERE id = $7`,
    [
      input.taskId,
      input.startedAt,
      input.endedAt,
      input.durationSec,
      input.categoryId ?? null,
      input.intention ?? null,
      sessionId,
    ],
  );
}

/** Delete a session by id — used when its source time block is removed. */
export async function deleteSession(sessionId: number): Promise<void> {
  const database = await getDb();
  await database.execute("DELETE FROM sessions WHERE id = $1", [sessionId]);
}

export async function startSession(
  taskId: number | null,
  phase: string,
  categoryId?: number | null,
  intention?: string | null,
): Promise<number> {
  const database = await getDb();
  const result = await database.execute(
    "INSERT INTO sessions (task_id, phase, started_at, duration_sec, completed, category_id, intention) VALUES ($1, $2, datetime('now', 'localtime'), 0, 0, $3, $4) RETURNING id",
    [taskId, phase, categoryId ?? null, intention ?? null],
  );
  return result.lastInsertId as number;
}

/** Focus duration is always computed by the caller (focused time: planned
 *  duration − remaining + overtime); the DB never derives it from wall clock,
 *  which would count paused time. `endedAtMs` stamps the row at a specific
 *  moment instead of "now" — used when a process-death restore finishes a
 *  session at its original deadline, possibly long after that moment. */
export async function finishSession(
  sessionId: number,
  durationSec: number,
  mood?: string,
  notes?: string,
  endedAtMs?: number,
): Promise<void> {
  const database = await getDb();
  await database.execute(
    `
    UPDATE sessions
    SET ended_at = COALESCE($5, datetime('now', 'localtime')),
        duration_sec = $2,
        completed = 1,
        mood = $3,
        notes = $4
    WHERE id = $1
  `,
    [
      sessionId,
      durationSec,
      mood ?? null,
      notes ?? null,
      endedAtMs === undefined ? null : toLocalSqlDateTime(endedAtMs),
    ],
  );
}

export async function abandonSession(sessionId: number): Promise<void> {
  const database = await getDb();
  await database.execute(
    "DELETE FROM sessions WHERE id = $1 AND completed = 0",
    [sessionId],
  );
}

/**
 * Close a session in place with the focused time it actually accrued.
 *
 * `completed` is false when the countdown never reached zero — the case a skip
 * produces. The session then counts as started but not completed, so it must be
 * this row rather than a second one.
 */
export async function closeSession(
  sessionId: number,
  durationSec: number,
  completed: boolean,
): Promise<void> {
  const database = await getDb();
  await database.execute(
    `
    UPDATE sessions
    SET ended_at = datetime('now', 'localtime'),
        duration_sec = $2,
        completed = $3
    WHERE id = $1
  `,
    [sessionId, durationSec, completed ? 1 : 0],
  );
}

/**
 * Abandon session rows left open by an unclean exit. Their focused time cannot
 * be recovered, so they are discarded rather than left behind counting as
 * started sessions.
 *
 * `keepSessionId` spares one row: the session a persisted live-timer snapshot
 * still owns. That row is recoverable on restore and must survive the sweep —
 * dropping it would turn an intentionally running background session into the
 * very unclean-exit row this sweep exists to remove.
 */
export async function reconcileStaleSessions(
  keepSessionId: number | null = null,
): Promise<number> {
  const database = await getDb();
  const stale =
    keepSessionId === null
      ? await database.select<{ id: number }[]>(
          "SELECT id FROM sessions WHERE completed = 0 AND ended_at IS NULL",
        )
      : await database.select<{ id: number }[]>(
          "SELECT id FROM sessions WHERE completed = 0 AND ended_at IS NULL AND id != $1",
          [keepSessionId],
        );
  if (stale.length === 0) return 0;
  if (keepSessionId === null) {
    await database.execute(
      "DELETE FROM sessions WHERE completed = 0 AND ended_at IS NULL",
    );
  } else {
    await database.execute(
      "DELETE FROM sessions WHERE completed = 0 AND ended_at IS NULL AND id != $1",
      [keepSessionId],
    );
  }
  return stale.length;
}

/**
 * Claim the one-time task pomodoro increment for a completed session. The
 * UPDATE flips the durable marker only once, so a retry after a crash (or a
 * double restore) cannot increment the same session's task twice, while a
 * crash between finishing the row and incrementing the task still lets the
 * next launch claim it.
 */
export async function claimSessionPomoCompletion(
  sessionId: number,
): Promise<boolean> {
  const database = await getDb();
  const result = await database.execute(
    "UPDATE sessions SET pomo_recorded = 1 WHERE id = $1 AND pomo_recorded = 0",
    [sessionId],
  );
  return (result.rowsAffected ?? 0) > 0;
}

/** Fetch one session row by id, or null when absent. Used by the process-death
 *  restore to detect a session that was already finished before a crash, so
 *  the same completion is never written twice. */
export async function getSession(sessionId: number): Promise<Session | null> {
  const database = await getDb();
  const rows = await database.select<Session[]>(
    "SELECT * FROM sessions WHERE id = $1",
    [sessionId],
  );
  return rows.length > 0 ? rows[0] : null;
}

export async function getSessions(): Promise<Session[]> {
  const database = await getDb();
  return database.select<Session[]>(
    "SELECT * FROM sessions ORDER BY started_at DESC",
  );
}

export async function getTodaySessions(): Promise<Session[]> {
  const database = await getDb();
  return database.select<Session[]>(
    `
    SELECT
      s.*,
      t.name AS task_name,
      c.name AS category_name,
      c.color AS category_color
    FROM sessions s
    LEFT JOIN tasks t ON s.task_id = t.id
    LEFT JOIN categories c ON s.category_id = c.id
    WHERE date(s.started_at) = date('now', 'localtime') AND s.completed = 1
    ORDER BY s.started_at DESC
  `,
  );
}

export async function getWeekSessions(
  weekStart: string,
  weekEnd: string,
): Promise<WeekSession[]> {
  const database = await getDb();
  return database.select<WeekSession[]>(
    `
    SELECT
      s.id,
      s.task_id,
      t.name AS task_name,
      s.phase,
      s.started_at,
      s.duration_sec,
      s.completed,
      s.category_id,
      c.name AS category_name,
      c.color AS category_color,
      s.intention,
      s.mood,
      s.notes
    FROM sessions s
    LEFT JOIN tasks t ON s.task_id = t.id
    LEFT JOIN categories c ON s.category_id = c.id
    WHERE date(s.started_at) >= $1 AND date(s.started_at) <= $2 AND s.completed = 1
    ORDER BY s.started_at ASC
  `,
    [weekStart, weekEnd],
  );
}

export async function getWeekSummary(
  weekStart: string,
  weekEnd: string,
): Promise<WeekSummary> {
  const database = await getDb();
  const rows = await database.select<
    {
      total_seconds: number;
      total_sessions: number;
      work_sessions: number;
      break_sessions: number;
    }[]
  >(
    `
    SELECT
      COALESCE(SUM(duration_sec), 0) AS total_seconds,
      COALESCE(COUNT(*), 0) AS total_sessions,
      COALESCE(SUM(CASE WHEN phase = 'work' THEN 1 ELSE 0 END), 0) AS work_sessions,
      COALESCE(SUM(CASE WHEN phase != 'work' THEN 1 ELSE 0 END), 0) AS break_sessions
    FROM sessions
    WHERE date(started_at) >= $1 AND date(started_at) <= $2 AND completed = 1
  `,
    [weekStart, weekEnd],
  );

  const raw = rows[0];
  if (!raw || raw.total_sessions === 0) {
    return {
      total_seconds: 0,
      total_sessions: 0,
      work_sessions: 0,
      break_sessions: 0,
      avg_daily_seconds: 0,
      peak_day: null,
      peak_day_seconds: 0,
    };
  }

  const dayRows = await database.select<{ d: string; total: number }[]>(
    `
    SELECT date(started_at) AS d, COALESCE(SUM(duration_sec), 0) AS total
    FROM sessions
    WHERE date(started_at) >= $1 AND date(started_at) <= $2 AND completed = 1
    GROUP BY date(started_at)
    ORDER BY total DESC
    LIMIT 1
  `,
    [weekStart, weekEnd],
  );

  const activeDaysRows = await database.select<{ cnt: number }[]>(
    `
    SELECT COUNT(DISTINCT date(started_at)) AS cnt FROM sessions
    WHERE date(started_at) >= $1 AND date(started_at) <= $2 AND completed = 1
  `,
    [weekStart, weekEnd],
  );
  const activeDays = activeDaysRows[0]?.cnt ?? 0;

  return {
    total_seconds: raw.total_seconds,
    total_sessions: raw.total_sessions,
    work_sessions: raw.work_sessions,
    break_sessions: raw.break_sessions,
    avg_daily_seconds:
      activeDays > 0 ? Math.round(raw.total_seconds / activeDays) : 0,
    peak_day: dayRows[0]?.d ?? null,
    peak_day_seconds: dayRows[0]?.total ?? 0,
  };
}
