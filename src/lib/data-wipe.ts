/**
 * Tables removed by Settings → Privacy → "Clear All Data".
 *
 * Every table `initDb` creates must appear here, ordered so dependent rows go
 * before the parents they reference: `time_blocks` and `sessions` both point at
 * `tasks` and `categories`. A table missing from this list survives the wipe
 * while the UI still reports that all data was cleared, so
 * `data-wipe.test.ts` asserts this stays in step with the schema.
 */
export const WIPED_TABLES = [
  "time_blocks",
  "sessions",
  "journal_entries",
  "badge_awards",
  "presets",
  "tasks",
  "categories",
  "settings",
  "_schema_meta",
] as const;

export type WipedTable = (typeof WIPED_TABLES)[number];

/**
 * What each wiped table means to the user, for the confirmation copy.
 *
 * Keyed by `WipedTable`, so adding a table to `WIPED_TABLES` fails the
 * typecheck until it is labeled here: the confirmation cannot claim less than
 * the wipe actually removes. Kept honest about settings and history, which go
 * too.
 */
export const WIPED_TABLE_LABELS: Record<WipedTable, string> = {
  time_blocks: "Time blocks",
  sessions: "Focus sessions and your session history",
  journal_entries: "Journal entries",
  badge_awards: "Earned badges",
  presets: "Timer presets",
  tasks: "Tasks",
  categories: "Categories",
  settings: "App settings and preferences",
  _schema_meta:
    "Internal database bookkeeping (your database is rebuilt on next launch)",
};

/** Wipe targets in plain language, in the order they are deleted. */
export const WIPED_ITEM_LABELS: readonly string[] = WIPED_TABLES.map(
  (table) => WIPED_TABLE_LABELS[table],
);
