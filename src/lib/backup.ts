import { appDataDir, join } from "@tauri-apps/api/path";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeFile } from "@tauri-apps/plugin-fs";
import { getDb } from "@/lib/db/schema";
import { isTauri } from "@/lib/tauri";

/** Schema version this build writes/accepts. Must stay in sync with schema.ts targetVersion. */
export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_SCHEMA_VERSION = 6;
export const BACKUP_APP_ID = "kairos";

/** Tables that get dumped on export and re-inserted on restore, in dependency order. */
const TABLES = [
  "categories",
  "tasks",
  "sessions",
  "presets",
  "settings",
  "time_blocks",
  "journal_entries",
  "badge_awards",
] as const;

type TableName = (typeof TABLES)[number];

type ValueKind = "integer" | "text";

interface ColumnSpec {
  kind: ValueKind;
  /**
   * Whether the column rejects an explicit null. PRIMARY KEY columns are
   * treated as not-null even when SQLite's `PRAGMA table_info` reports
   * `notnull = 0` for them, which it does for `INTEGER PRIMARY KEY`.
   */
  notNull: boolean;
  /** Domain floor for integer columns (durations and counts are non-negative). */
  min?: number;
}

/**
 * The shape every restored row must satisfy, mirroring the schema in
 * `lib/db/schema.ts`. A backup-restore test asserts this agrees with
 * `PRAGMA table_info` for every table, so this cannot silently drift.
 */
const TABLE_SPEC: Record<TableName, Record<string, ColumnSpec>> = {
  categories: {
    id: { kind: "integer", notNull: true },
    name: { kind: "text", notNull: true },
    color: { kind: "text", notNull: true },
    created_at: { kind: "text", notNull: false },
  },
  tasks: {
    id: { kind: "integer", notNull: true },
    name: { kind: "text", notNull: true },
    estimated_pomos: { kind: "integer", notNull: true, min: 0 },
    completed_pomos: { kind: "integer", notNull: true, min: 0 },
    created_at: { kind: "text", notNull: false },
    archived: { kind: "integer", notNull: false, min: 0 },
    project: { kind: "text", notNull: false },
    priority: { kind: "text", notNull: false },
    category_id: { kind: "integer", notNull: false },
  },
  sessions: {
    id: { kind: "integer", notNull: true },
    task_id: { kind: "integer", notNull: false },
    phase: { kind: "text", notNull: true },
    started_at: { kind: "text", notNull: false },
    ended_at: { kind: "text", notNull: false },
    duration_sec: { kind: "integer", notNull: true, min: 0 },
    completed: { kind: "integer", notNull: true, min: 0 },
    category_id: { kind: "integer", notNull: false },
    intention: { kind: "text", notNull: false },
    mood: { kind: "text", notNull: false },
    notes: { kind: "text", notNull: false },
    pomo_recorded: { kind: "integer", notNull: true, min: 0 },
  },
  presets: {
    id: { kind: "integer", notNull: true },
    name: { kind: "text", notNull: true },
    work_duration: { kind: "integer", notNull: true, min: 0 },
    short_break_duration: { kind: "integer", notNull: true, min: 0 },
    long_break_duration: { kind: "integer", notNull: true, min: 0 },
    pomos_before_long_break: { kind: "integer", notNull: true, min: 0 },
    created_at: { kind: "text", notNull: false },
  },
  settings: {
    key: { kind: "text", notNull: true },
    value: { kind: "text", notNull: true },
  },
  time_blocks: {
    id: { kind: "integer", notNull: true },
    title: { kind: "text", notNull: false },
    start_time: { kind: "text", notNull: true },
    end_time: { kind: "text", notNull: true },
    task_id: { kind: "integer", notNull: false },
    category_id: { kind: "integer", notNull: false },
    color: { kind: "text", notNull: false },
    completed: { kind: "integer", notNull: true, min: 0 },
    created_at: { kind: "text", notNull: false },
    session_id: { kind: "integer", notNull: false },
  },
  journal_entries: {
    id: { kind: "integer", notNull: true },
    date: { kind: "text", notNull: true },
    content: { kind: "text", notNull: true },
    created_at: { kind: "text", notNull: false },
    updated_at: { kind: "text", notNull: false },
  },
  badge_awards: {
    badge_id: { kind: "text", notNull: true },
    earned_at: { kind: "text", notNull: true },
    trigger_session_id: { kind: "integer", notNull: false },
    announced_at: { kind: "text", notNull: false },
  },
};

/** Derived from TABLE_SPEC so the allowed-column list cannot drift from it. */
const TABLE_COLUMNS: Record<string, string[]> = Object.fromEntries(
  Object.entries(TABLE_SPEC).map(([table, columns]) => [
    table,
    Object.keys(columns),
  ]),
);

/** Keys that must never appear as a column name in a restored row. */
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Per-column fallbacks applied when a backup row has NULL/undefined for a
 * NOT NULL column, or for a column the read path relies on. Without these,
 * such rows violate constraints and get silently skipped during restore —
 * which is why tasks appeared not to restore: a NULL `archived` makes
 * getTasks()'s `WHERE archived = 0` filter hide the row, and NULL
 * estimated/completed_pomos violate NOT NULL.
 */
const COLUMN_DEFAULTS: Record<string, Record<string, unknown>> = {
  tasks: {
    estimated_pomos: 1,
    completed_pomos: 0,
    archived: 0,
    name: "Untitled",
  },
  sessions: {
    phase: "work",
    duration_sec: 0,
    completed: 0,
    pomo_recorded: 0,
  },
  categories: {
    name: "Untitled",
    color: "#c2652a",
  },
};

/**
 * Resolve a cell value for insert: undefined → default (if any) → null.
 * Defaults keep NOT NULL columns valid and ensure columns the read path
 * depends on (e.g. tasks.archived, used by `WHERE archived = 0`) are set.
 */
export function resolveValue(
  table: string,
  col: string,
  raw: unknown,
): unknown {
  if (raw !== undefined && raw !== null) return raw;
  const defaults = COLUMN_DEFAULTS[table];
  if (defaults && col in defaults) return defaults[col];
  return null;
}

export interface BackupFile {
  app: string;
  formatVersion: number;
  exportedAt: string;
  schemaVersion: number;
  data: Record<string, Record<string, unknown>[]>;
}

export interface BackupResult {
  ok: boolean;
  /** Path written (export) or read (import), when applicable. */
  path?: string;
  error?: string;
  /** Counts restored per table (import only). */
  counts?: Record<string, number>;
  /** Validation failures, when the payload was refused (import only). */
  problems?: string[];
  /** Rows the payload contained that were not restored (import only). */
  skipped?: number;
  /** Where the pre-restore snapshot was written (import only). */
  snapshotPath?: string;
}

export interface RestoreOutcome {
  ok: boolean;
  error?: string;
  /** Every validation failure found, so one attempt reports them all. */
  problems?: string[];
  /** Counts restored per table. */
  counts?: Record<string, number>;
  /** Rows the payload contained that the database did not accept. */
  skipped?: number;
  /** Where the pre-restore snapshot was written, when one was taken. */
  snapshotPath?: string;
}

export interface RestoreOptions {
  /**
   * Write a snapshot of the current data before anything is replaced, and
   * return the path it went to. Injection point so the destructive path is
   * testable without the file system; `importBackup` supplies the real writer.
   */
  writeSnapshot?: (json: string) => Promise<string>;
}

async function dumpTable(db: Awaited<ReturnType<typeof getDb>>, table: string) {
  try {
    return await db.select<Record<string, unknown>[]>(`SELECT * FROM ${table}`);
  } catch {
    // Table may not exist on an older DB that hasn't migrated yet.
    return [];
  }
}

/** Read the whole database into a backup payload. */
async function buildBackupPayload(
  db: Awaited<ReturnType<typeof getDb>>,
): Promise<BackupFile> {
  const data: BackupFile["data"] = {};
  for (const table of TABLES) {
    data[table] = await dumpTable(db, table);
  }

  let schemaVersion = 0;
  try {
    const rows = await db.select<{ value: string }[]>(
      "SELECT value FROM _schema_meta WHERE key = 'version'",
    );
    if (rows.length > 0) schemaVersion = Number(rows[0].value);
  } catch {
    // ignore
  }

  return {
    app: BACKUP_APP_ID,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    schemaVersion,
    data,
  };
}

/**
 * Export the entire local database to a versioned JSON file.
 * Returns BACKUP_RESULT with the written path, or an error.
 */
export async function exportBackup(): Promise<BackupResult> {
  if (!isTauri()) return { ok: false, error: "Not running in desktop mode." };

  try {
    const db = await getDb();
    const payload = await buildBackupPayload(db);

    const defaultFilename = `kairos-backup-${new Date()
      .toISOString()
      .slice(0, 19)
      .replace(/[:T]/g, "-")}.json`;

    const filePath = await save({
      defaultPath: defaultFilename,
      filters: [{ name: "Kairos Backup", extensions: ["json"] }],
      title: "Save Kairos Backup",
    });

    if (!filePath) return { ok: false, error: "Cancelled" };

    await writeFile(
      filePath,
      new TextEncoder().encode(JSON.stringify(payload, null, 2)),
    );
    return { ok: true, path: filePath };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message ?? "Unknown error" };
  }
}

const MAX_REPORTED_PROBLEMS = 10;

/**
 * Decide whether a parsed backup can be restored faithfully.
 *
 * This runs before the snapshot and long before any existing row is deleted.
 * Anything it cannot prove is restorable is a refusal: a partially-applied
 * restore is how a user loses history, so "probably fine" is not good enough.
 *
 * A payload that fails here must cause zero writes.
 */
export function validateBackupPayload(
  payload: unknown,
): { ok: true; payload: BackupFile } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const reject = (message: string) => {
    problems.push(message);
  };

  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload)
  ) {
    return { ok: false, problems: ["not a JSON object"] };
  }

  const p = payload as Record<string, unknown>;

  if (p.app !== BACKUP_APP_ID) {
    reject(`app id is ${JSON.stringify(p.app)}, expected ${BACKUP_APP_ID}`);
  }

  const formatVersion =
    typeof p.formatVersion === "number" ? p.formatVersion : 0;
  if (formatVersion > BACKUP_FORMAT_VERSION) {
    reject(
      `format version ${formatVersion} is newer than this build supports (${BACKUP_FORMAT_VERSION})`,
    );
  }

  const schemaVersion =
    typeof p.schemaVersion === "number" ? p.schemaVersion : 0;
  if (schemaVersion > BACKUP_SCHEMA_VERSION) {
    reject(
      `schema version ${schemaVersion} is newer than this build supports (${BACKUP_SCHEMA_VERSION})`,
    );
  }

  const data = p.data;
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    reject("data is missing or is not an object");
    return { ok: false, problems };
  }

  const dataKeys = Object.keys(data);
  const unknownTables = dataKeys.filter(
    (key) => !(TABLES as readonly string[]).includes(key),
  );
  if (unknownTables.length > 0) {
    // Refused rather than dropped: a table we do not understand would be
    // silently discarded, which is data loss.
    reject(`data contains unknown tables: ${unknownTables.join(", ")}`);
  }

  if (dataKeys.length === 0) {
    reject(
      "data contains no tables, so restoring it would erase everything and put nothing back",
    );
  }

  for (const table of TABLES) {
    if (!(table in data)) continue;
    const rows = (data as Record<string, unknown>)[table];
    if (!Array.isArray(rows)) {
      reject(`data.${table} is not an array`);
      continue;
    }
    const spec = TABLE_SPEC[table];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (typeof row !== "object" || row === null || Array.isArray(row)) {
        reject(`data.${table}[${i}] is not an object`);
        continue;
      }
      const entries = Object.entries(row as Record<string, unknown>);
      if (entries.length === 0) {
        // A row with no columns has nothing to insert, so it cannot be
        // restored faithfully.
        reject(`data.${table}[${i}] has no columns`);
        continue;
      }
      for (const [key, value] of entries) {
        const path = `data.${table}[${i}].${key}`;
        if (FORBIDDEN_KEYS.has(key)) {
          reject(`${path} uses a forbidden key name`);
          continue;
        }
        const column = spec[key];
        if (!column) {
          reject(`${path} is not a column of ${table}`);
          continue;
        }
        if (value === null) {
          if (column.notNull)
            reject(`${path} is null but the column is NOT NULL`);
          continue;
        }
        if (column.kind === "text") {
          if (typeof value !== "string") {
            reject(`${path} should be text but is ${typeof value}`);
          }
          continue;
        }
        // integer
        if (typeof value !== "number" || !Number.isFinite(value)) {
          reject(`${path} should be a finite number but is ${String(value)}`);
          continue;
        }
        if (!Number.isInteger(value)) {
          reject(`${path} should be an integer but is ${value}`);
          continue;
        }
        // A defined ceiling as well as a floor: a value beyond the safe integer
        // range would pass validation and then misbehave downstream.
        if (Math.abs(value) > Number.MAX_SAFE_INTEGER) {
          reject(`${path} is outside the supported numeric range`);
          continue;
        }
        if (column.min !== undefined && value < column.min) {
          reject(`${path} is ${value}, below the minimum ${column.min}`);
        }
      }
    }
  }

  if (problems.length > 0) {
    const shown = problems.slice(0, MAX_REPORTED_PROBLEMS);
    if (problems.length > shown.length) {
      shown.push(`and ${problems.length - shown.length} more problem(s)`);
    }
    return { ok: false, problems: shown };
  }

  return { ok: true, payload: payload as BackupFile };
}

/**
 * Restore a parsed payload. DESTRUCTIVE: clears all existing rows in the
 * affected tables before re-inserting.
 *
 * Validates the whole payload first and returns without writing anything if it
 * is not restorable. Takes the payload rather than a file path so the
 * destructive path is testable without a file dialog.
 */
export async function restoreBackupPayload(
  payload: unknown,
  options: RestoreOptions = {},
): Promise<RestoreOutcome> {
  const validation = validateBackupPayload(payload);
  if (!validation.ok) {
    return {
      ok: false,
      error: `Restore refused: ${validation.problems[0]}`,
      problems: validation.problems,
    };
  }

  const data = validation.payload.data;
  let snapshotPath: string | undefined;
  /** Only once this flips can the database differ from its original state. */
  let wipeStarted = false;

  try {
    const db = await getDb();

    // Snapshot before the first destructive statement. The plugin cannot give
    // us a reliable transaction across this shared connection, so the snapshot
    // is the recovery path when a restore does not finish.
    if (options.writeSnapshot) {
      const snapshot = await buildBackupPayload(db);
      snapshotPath = await options.writeSnapshot(
        JSON.stringify(snapshot, null, 2),
      );
    }

    const counts: Record<string, number> = {};

    // NOTE: We intentionally do NOT use an explicit transaction
    // (BEGIN/COMMIT/ROLLBACK). The @tauri-apps/plugin-sql connection is a
    // shared singleton; background polling (TodayFocus 10s, analytics) issues
    // statements concurrently, and explicit transaction control through this
    // plugin is unreliable — it produces "cannot start a transaction within a
    // transaction" when a prior failed rollback left the connection in a
    // transactional state, or when an interleaved statement auto-begins one.
    //
    // Autocommit avoids that entirely: each statement commits and releases the
    // write lock immediately, so no lock is held across the multi-second
    // import. That also REDUCES contention with polling vs. a long-held
    // transaction. Per-statement retry handles momentary SQLITE_BUSY.
    //
    // We deliberately do NOT toggle PRAGMA foreign_keys here. The restore wipes
    // in reverse dependency order and inserts in forward order, so FK refs are
    // always satisfied. Toggling the pragma would change global connection
    // state for unrelated concurrent operations on this shared connection.
    await db.execute("PRAGMA busy_timeout = 15000").catch(() => {});

    const isBusyError = (e: unknown) =>
      /database is locked|SQLITE_BUSY|code: 5/i.test(
        String((e as Error)?.message ?? e),
      );

    /** Run a write statement, retrying on SQLITE_BUSY with backoff. */
    const execWithRetry = async (sql: string, params: unknown[] = []) => {
      for (let attempt = 1; attempt <= 5; attempt++) {
        try {
          await db.execute(sql, params);
          return;
        } catch (e) {
          if (!isBusyError(e) || attempt === 5) throw e;
          await new Promise((r) => setTimeout(r, attempt * 300));
        }
      }
    };

    // Wipe (reverse dependency order so FK refs clear cleanly).
    wipeStarted = true;
    for (const table of [...TABLES].reverse()) {
      try {
        await execWithRetry(`DELETE FROM ${table}`);
      } catch (e) {
        const msg = (e as Error)?.message ?? "";
        if (!msg.toLowerCase().includes("no such table")) throw e;
        // table may not exist pre-migration; ignore
      }
    }

    // Re-insert (forward dependency order).
    for (const table of TABLES) {
      const rows = data[table] ?? [];
      counts[table] = 0;
      if (rows.length === 0) continue;

      const allowedCols = TABLE_COLUMNS[table] ?? [];
      const validRows = rows.filter((row) => {
        const cols = Object.keys(row).filter((c) => allowedCols.includes(c));
        return cols.length > 0;
      });
      if (validRows.length === 0) continue;

      // Union of allowed columns across ALL valid rows. Deriving from the first
      // row only would drop a column whenever a later row has it but the first
      // doesn't (sparse backups), silently losing data and/or causing per-row
      // inserts to omit required columns.
      const colsSet = new Set<string>();
      for (const row of validRows) {
        for (const c of Object.keys(row)) {
          if (allowedCols.includes(c)) colsSet.add(c);
        }
      }
      const cols = Array.from(colsSet);

      const BATCH_SIZE = 500;
      for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
        const batch = validRows.slice(i, i + BATCH_SIZE);
        const allValues: unknown[] = [];
        const rowPlaceholders: string[] = [];
        let paramIndex = 1;

        for (const row of batch) {
          const placeholders = cols.map(() => `$${paramIndex++}`);
          rowPlaceholders.push(`(${placeholders.join(", ")})`);
          for (const col of cols) {
            allValues.push(
              resolveValue(table, col, (row as Record<string, unknown>)[col]),
            );
          }
        }

        try {
          await execWithRetry(
            `INSERT INTO ${table} (${cols.join(", ")}) VALUES ${rowPlaceholders.join(", ")}`,
            allValues,
          );
          counts[table] += batch.length;
        } catch (e) {
          // Batch failed — fall back to one-by-one so a single bad row
          // doesn't abort the whole table.
          console.warn(
            `[backup] Batch insert for ${table} failed, trying one-by-one`,
            (e as Error)?.message,
          );
          for (const row of batch) {
            try {
              const singlePlaceholders = cols.map((_, idx) => `$${idx + 1}`);
              const singleValues = cols.map((col) =>
                resolveValue(table, col, (row as Record<string, unknown>)[col]),
              );
              await execWithRetry(
                `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${singlePlaceholders.join(", ")})`,
                singleValues,
              );
              counts[table]++;
            } catch (singleErr) {
              console.warn(
                `[backup] Skipped ${table} row:`,
                (singleErr as Error)?.message,
              );
            }
          }
        }
      }
    }

    // A row the payload contained but the database refused is data loss the
    // user has to hear about, so it is never reported as success.
    const expected = TABLES.reduce(
      (total, table) => total + (data[table]?.length ?? 0),
      0,
    );
    const restored = Object.values(counts).reduce((a, b) => a + b, 0);
    const skipped = expected - restored;
    const snapshotNote = snapshotPath
      ? ` Your previous data was snapshotted to ${snapshotPath}.`
      : "";

    if (skipped > 0) {
      return {
        ok: false,
        counts,
        skipped,
        snapshotPath,
        error: `Restore incomplete: ${restored} of ${expected} rows were restored and ${skipped} could not be saved.${snapshotNote}`,
      };
    }

    return { ok: true, counts, skipped: 0, snapshotPath };
  } catch (e) {
    console.error("[backup] Restore failed:", e);
    const err = e as Error;
    const snapshotNote = snapshotPath
      ? ` Your previous data was snapshotted to ${snapshotPath}.`
      : "";
    // A failure before the wipe left the database exactly as it was; saying it
    // "may be partly restored" there would be alarming and wrong.
    const stateNote = wipeStarted
      ? " The database may be partly restored, not in its original state."
      : " Nothing was changed: the restore stopped before replacing any data.";
    return {
      ok: false,
      snapshotPath,
      error: `${err?.message ?? "Unknown error"}${stateNote}${snapshotNote} (see dev console for details)`,
    };
  }
}

/**
 * Pick a backup file and restore it.
 *
 * DESTRUCTIVE and not reversible: the restore clears the affected tables before
 * re-inserting. Callers must confirm with the user first.
 */
export async function importBackup(): Promise<BackupResult> {
  if (!isTauri()) return { ok: false, error: "Not running in desktop mode." };

  let filePath: string | null = null;
  try {
    const picked = await open({
      multiple: false,
      filters: [{ name: "Kairos Backup", extensions: ["json"] }],
      title: "Select a Kairos Backup to Restore",
    });
    filePath = typeof picked === "string" ? picked : null;
    if (!filePath) return { ok: false, error: "Cancelled" };

    const raw = await readTextFile(filePath);
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new Error("Could not parse backup file: invalid JSON.");
    }

    const outcome = await restoreBackupPayload(payload, {
      writeSnapshot: async (json) => {
        // Snapshots live in this app's own data directory, so no file dialog is
        // needed and nothing outside the app's sandbox is touched.
        const directory = await appDataDir();
        const stamp = new Date()
          .toISOString()
          .slice(0, 19)
          .replace(/[:T]/g, "-");
        const snapshotPath = await join(
          directory,
          `kairos-pre-restore-${stamp}.json`,
        );
        await writeFile(snapshotPath, new TextEncoder().encode(json));
        return snapshotPath;
      },
    });
    return { ...outcome, path: filePath };
  } catch (e) {
    console.error("[backup] Import failed:", e);
    const err = e as Error;
    return {
      ok: false,
      path: filePath ?? undefined,
      error: err?.message
        ? `${err.message} (see dev console for details)`
        : "Unknown error (see dev console for details)",
    };
  }
}
