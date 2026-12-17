import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BACKUP_APP_ID,
  BACKUP_FORMAT_VERSION,
  BACKUP_SCHEMA_VERSION,
  restoreBackupPayload,
} from "@/lib/backup";
import { addSession, addTask, getDb, getSessions, getTasks } from "@/lib/db";
import { installRealDb } from "@/test/helpers/real-db";

/** A payload shaped exactly like exportBackup writes. */
function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    app: BACKUP_APP_ID,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: "2026-01-01T00:00:00.000Z",
    schemaVersion: BACKUP_SCHEMA_VERSION,
    data: {
      categories: [],
      tasks: [],
      sessions: [],
      presets: [],
      settings: [],
      time_blocks: [],
      journal_entries: [],
      badge_awards: [],
    },
    ...overrides,
  };
}

describe("restore refuses payloads it cannot faithfully restore", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
    // Existing history that a refused restore must not damage.
    const taskId = await addTask("Existing task", 2);
    await addSession(taskId, "work", 1500, true);
  });

  afterEach(() => {
    teardown();
  });

  const refusals: Array<[string, unknown]> = [
    ["a non-object payload", 42],
    ["a null payload", null],
    ["an array payload", []],
    ["a payload with a foreign app id", validPayload({ app: "not-kairos" })],
    [
      "a payload from a newer format version",
      validPayload({ formatVersion: BACKUP_FORMAT_VERSION + 1 }),
    ],
    [
      "a payload from a newer schema version",
      validPayload({ schemaVersion: BACKUP_SCHEMA_VERSION + 1 }),
    ],
    ["a payload with no data member", validPayload({ data: undefined })],
    ["a payload with a null data member", validPayload({ data: null })],
    ["a payload with an array data member", validPayload({ data: [] })],
    ["a payload whose data names no known table", validPayload({ data: {} })],
    [
      "a payload with an unknown table",
      validPayload({
        data: { ...validPayload().data, not_a_table: [] },
      }),
    ],
    [
      "a table that is not an array",
      validPayload({ data: { ...validPayload().data, tasks: { id: 1 } } }),
    ],
    [
      "a row that is not an object",
      validPayload({ data: { ...validPayload().data, tasks: ["nope"] } }),
    ],
    [
      "a row with no columns",
      validPayload({ data: { ...validPayload().data, tasks: [{}] } }),
    ],
    [
      "a row with a column the table does not have",
      validPayload({
        data: {
          ...validPayload().data,
          tasks: [{ id: 1, name: "ok", invented_column: true }],
        },
      }),
    ],
    [
      "a text column given a number",
      validPayload({
        data: { ...validPayload().data, tasks: [{ id: 1, name: 12345 }] },
      }),
    ],
    [
      "an integer column given a string",
      validPayload({
        data: { ...validPayload().data, tasks: [{ id: "one", name: "ok" }] },
      }),
    ],
    [
      "a non-finite duration",
      validPayload({
        data: {
          ...validPayload().data,
          sessions: [
            {
              id: 1,
              phase: "work",
              duration_sec: Number.POSITIVE_INFINITY,
              completed: 1,
            },
          ],
        },
      }),
    ],
    [
      "a negative duration",
      validPayload({
        data: {
          ...validPayload().data,
          sessions: [
            { id: 1, phase: "work", duration_sec: -1500, completed: 1 },
          ],
        },
      }),
    ],
    [
      "a prototype-polluting key",
      validPayload({
        data: {
          ...validPayload().data,
          tasks: [
            JSON.parse('{"id":1,"name":"ok","__proto__":{"polluted":true}}'),
          ],
        },
      }),
    ],
  ];

  it.each(refusals)("refuses %s", async (_label, payload) => {
    const tasksBefore = await getTasks();
    const sessionsBefore = await getSessions();

    const result = await restoreBackupPayload(payload);

    expect(result.ok).toBe(false);
    expect(result.error ?? result.problems?.join(" ")).toBeTruthy();
    // The refused restore must not have touched existing history.
    expect(await getTasks()).toEqual(tasksBefore);
    expect(await getSessions()).toEqual(sessionsBefore);
  });
});

describe("restore accepts a faithful payload", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
  });

  afterEach(() => {
    teardown();
  });

  it("accepts a row built from every real column of every table", async () => {
    // Drift guard: the validator's column knowledge must cover the real schema,
    // or a legitimate backup would be refused. Values are typed from PRAGMA.
    const db = await getDb();
    const data: Record<string, unknown[]> = {};
    const tables = [
      "categories",
      "tasks",
      "sessions",
      "presets",
      "settings",
      "time_blocks",
      "journal_entries",
      "badge_awards",
    ];

    for (const table of tables) {
      const columns = await db.select<{ name: string; type: string }[]>(
        `PRAGMA table_info(${table})`,
      );
      expect(columns.length).toBeGreaterThan(0);

      const row: Record<string, unknown> = {};
      for (const column of columns) {
        const declared = column.type.toUpperCase();
        row[column.name] =
          declared === "INTEGER" || declared === "BOOLEAN" ? 1 : "text";
      }
      // time_blocks enforces CHECK (end_time > start_time); keep the generated
      // row valid so this test stays about schema agreement, not that CHECK.
      if (table === "time_blocks") {
        row.start_time = "2026-01-01 09:00:00";
        row.end_time = "2026-01-01 10:00:00";
      }
      data[table] = [row];
    }

    const result = await restoreBackupPayload(validPayload({ data }));

    expect(result.problems ?? []).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("restores exact rows and reports counts", async () => {
    const payload = validPayload({
      data: {
        ...validPayload().data,
        tasks: [
          {
            id: 7,
            name: "Restored task",
            estimated_pomos: 3,
            completed_pomos: 1,
          },
        ],
        sessions: [
          {
            id: 11,
            task_id: 7,
            phase: "work",
            duration_sec: 900,
            completed: 1,
          },
        ],
      },
    });

    const result = await restoreBackupPayload(payload);

    expect(result.ok).toBe(true);
    expect(result.counts?.tasks).toBe(1);
    expect(result.counts?.sessions).toBe(1);

    const tasks = await getTasks();
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ id: 7, name: "Restored task" });

    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ id: 11, duration_sec: 900 });
  });
});
