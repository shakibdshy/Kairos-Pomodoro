import { DEFAULT_CATEGORY_COLOR } from "@/lib/constants";
import { type DbDriver, getDriver } from "./driver";

let writeQueue: Promise<void> = Promise.resolve();

/**
 * Serialize multi-statement writes without explicit BEGIN/COMMIT commands.
 * The Tauri SQL plugin autocommits statements on this shared connection, and
 * explicit transaction control can leave COMMIT with no active transaction.
 */
export async function withSerializedWrite<T>(
  work: (database: DbDriver) => Promise<T>,
): Promise<T> {
  const previous = writeQueue;
  let release!: () => void;
  writeQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;
  try {
    return await work(await getDb());
  } finally {
    release();
  }
}

/**
 * The data layer's only handle on the database. The connection itself, and how
 * it is obtained, live behind the driver seam in `./driver`.
 */
export async function getDb(): Promise<DbDriver> {
  return getDriver();
}

export type ExpectedColumn = { table: string; column?: string };

/**
 * What each migration block is supposed to leave behind. Used to detect a
 * version that was recorded but never actually applied, which is exactly what
 * the old runner did whenever one of its statements failed.
 */
const EXPECTED_SCHEMA: Record<number, ExpectedColumn[]> = {
  1: [
    { table: "tasks", column: "project" },
    { table: "tasks", column: "priority" },
    { table: "tasks", column: "category_id" },
    { table: "sessions", column: "category_id" },
    { table: "sessions", column: "intention" },
    { table: "sessions", column: "mood" },
    { table: "sessions", column: "notes" },
  ],
  2: [{ table: "presets" }],
  3: [{ table: "time_blocks" }, { table: "journal_entries" }],
  4: [{ table: "time_blocks", column: "session_id" }],
  5: [{ table: "badge_awards" }],
  6: [{ table: "sessions", column: "pomo_recorded" }],
};

export async function readSchemaVersion(db: DbDriver): Promise<number> {
  try {
    const rows = await db.select<{ value: string }[]>(
      "SELECT value FROM _schema_meta WHERE key = 'version'",
    );
    return rows.length > 0 ? Number(rows[0].value) : 0;
  } catch {
    // Fresh database: _schema_meta does not exist yet.
    return 0;
  }
}

async function tableColumns(db: DbDriver, table: string): Promise<string[]> {
  const rows = await db.select<{ name: string }[]>(
    `PRAGMA table_info(${table})`,
  );
  return rows.map((row) => row.name);
}

/** A statement that was already applied is not a failure. */
function isAlreadyApplied(error: unknown): boolean {
  const message = String((error as Error)?.message ?? error).toLowerCase();
  return (
    message.includes("duplicate column") || message.includes("already exists")
  );
}

export interface MigrationPlan {
  currentVersion: number;
  targetVersion: number;
  migrations: Record<number, string[]>;
  expectations?: Record<number, ExpectedColumn[]>;
}

/**
 * Apply migrations up to `targetVersion`.
 *
 * The recorded version advances only after every statement in a block
 * succeeded, so a failure leaves the version where it was and the block is
 * retried on the next launch. Before applying, every already-recorded version
 * is checked against what it was supposed to leave behind; the earliest one
 * that did not is replayed, which repairs a database stamped by a run that
 * failed. Replaying is safe because the migrations are idempotent.
 */
export async function applyMigrations(
  db: DbDriver,
  plan: MigrationPlan,
): Promise<number> {
  const { currentVersion, targetVersion, migrations, expectations = {} } = plan;

  if (currentVersion > targetVersion) {
    throw new Error(
      `Database schema version ${currentVersion} is newer than this build supports (${targetVersion}). Update Kairos to open this database.`,
    );
  }

  let startFrom = currentVersion + 1;
  for (let v = 1; v <= currentVersion; v++) {
    const expected = expectations[v];
    if (!expected) continue;
    let satisfied = true;
    for (const item of expected) {
      const columns = await tableColumns(db, item.table);
      const present = item.column
        ? columns.includes(item.column)
        : columns.length > 0;
      if (!present) {
        satisfied = false;
        break;
      }
    }
    if (!satisfied) {
      console.warn(
        `[DB] Migration v${v} was recorded but not applied; replaying from v${v}.`,
      );
      startFrom = Math.min(startFrom, v);
    }
  }

  let applied = currentVersion;
  for (let v = startFrom; v <= targetVersion; v++) {
    const statements = migrations[v];
    if (!statements) continue;
    for (const sql of statements) {
      try {
        await db.execute(sql);
      } catch (error) {
        if (isAlreadyApplied(error)) continue;
        throw new Error(
          `Migration v${v} failed and was not recorded: ${
            (error as Error)?.message ?? String(error)
          }`,
        );
      }
    }
    // All statements succeeded: this is the only place the version moves.
    await db.execute(
      "INSERT OR REPLACE INTO _schema_meta (key, value) VALUES ('version', $1)",
      [String(v)],
    );
    applied = v;
  }

  return applied;
}

export async function initDb(): Promise<void> {
  const database = await getDb();

  // Wait up to 10s for locks instead of failing immediately with SQLITE_BUSY.
  await database.execute("PRAGMA busy_timeout = 10000");

  await database.execute(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      estimated_pomos INTEGER NOT NULL DEFAULT 1,
      completed_pomos INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      archived BOOLEAN DEFAULT 0
    )
  `);

  await database.execute(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER,
      phase TEXT NOT NULL,
      started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      ended_at DATETIME,
      duration_sec INTEGER NOT NULL,
      completed BOOLEAN NOT NULL DEFAULT 0,
      FOREIGN KEY (task_id) REFERENCES tasks(id)
    )
  `);

  await database.execute(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);

  await database.execute(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '${DEFAULT_CATEGORY_COLOR}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await database.execute(`
    CREATE TABLE IF NOT EXISTS _schema_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);

  // Versioned migrations
  const currentVersion = await readSchemaVersion(database);

  const migrations: Record<number, string[]> = {
    1: [
      "ALTER TABLE tasks ADD COLUMN project TEXT",
      "ALTER TABLE tasks ADD COLUMN priority TEXT",
      "ALTER TABLE tasks ADD COLUMN category_id INTEGER",
      "ALTER TABLE sessions ADD COLUMN category_id INTEGER",
      "ALTER TABLE sessions ADD COLUMN intention TEXT",
      "ALTER TABLE sessions ADD COLUMN mood TEXT",
      "ALTER TABLE sessions ADD COLUMN notes TEXT",
    ],
    2: [
      `CREATE TABLE IF NOT EXISTS presets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        work_duration INTEGER NOT NULL,
        short_break_duration INTEGER NOT NULL,
        long_break_duration INTEGER NOT NULL,
        pomos_before_long_break INTEGER NOT NULL DEFAULT 4,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
    ],
    3: [
      // Time-blocking: planned focus blocks shown on the calendar.
      `CREATE TABLE IF NOT EXISTS time_blocks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        task_id INTEGER,
        category_id INTEGER,
        color TEXT,
        completed BOOLEAN NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (task_id) REFERENCES tasks(id),
        FOREIGN KEY (category_id) REFERENCES categories(id),
        CHECK (end_time > start_time)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_time_blocks_start_date ON time_blocks(date(start_time))`,
      // Standalone journal entries (free-form daily reflections).
      `CREATE TABLE IF NOT EXISTS journal_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS idx_journal_entries_date ON journal_entries(date)`,
    ],
    4: [
      // Link each time block to the focus session it logs, so logged time
      // counts toward stats (Total Focus, sessions, streaks) just like a
      // completed countdown-timer session.
      "ALTER TABLE time_blocks ADD COLUMN session_id INTEGER REFERENCES sessions(id)",
      // Time blocks were previously stored as UTC ISO (`...Z`) via toISOString(),
      // while every other date in the app is local-naive (`yyyy-MM-dd HH:mm:ss`).
      // Convert existing rows to local-naive. The `LIKE '%Z'` guard makes this
      // idempotent: naive rows have no trailing Z and are left untouched, so
      // re-running the migration or restoring a converted backup is safe.
      "UPDATE time_blocks SET start_time = datetime(start_time, 'localtime'), end_time = datetime(end_time, 'localtime') WHERE start_time LIKE '%Z'",
    ],
    5: [
      `CREATE TABLE IF NOT EXISTS badge_awards (
        badge_id TEXT PRIMARY KEY,
        earned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        trigger_session_id INTEGER,
        announced_at DATETIME,
        FOREIGN KEY (trigger_session_id) REFERENCES sessions(id) ON DELETE SET NULL
      )`,
      "CREATE INDEX IF NOT EXISTS idx_badge_awards_announced ON badge_awards(announced_at)",
    ],
    6: [
      // Durable marker for the one-time task pomodoro increment of a
      // completed session. A process death between finishing the row and
      // updating the task must not lose (or repeat) the increment.
      "ALTER TABLE sessions ADD COLUMN pomo_recorded INTEGER NOT NULL DEFAULT 0",
    ],
  };

  const targetVersion = 6;

  await applyMigrations(database, {
    currentVersion,
    targetVersion,
    migrations,
    expectations: EXPECTED_SCHEMA,
  });

  // Seed default presets if none exist
  const presetCount = await database.select<{ count: number }[]>(
    "SELECT COUNT(*) as count FROM presets",
  );
  if (presetCount[0].count === 0) {
    await database.execute(`
      INSERT INTO presets (name, work_duration, short_break_duration, long_break_duration, pomos_before_long_break)
      VALUES 
        ('Classic Pomodoro', 1500, 300, 900, 4),
        ('Deep Work', 3600, 600, 1800, 3),
        ('Flow State', 5400, 900, 3600, 2),
        ('Quick Sprints', 900, 180, 600, 4)
    `);
  }
}
