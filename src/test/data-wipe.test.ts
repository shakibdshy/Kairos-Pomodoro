import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WIPED_TABLES } from "@/lib/data-wipe";
import { getDb } from "@/lib/db";
import { installRealDb } from "@/test/helpers/real-db";

/** Tables the real schema creates, observed rather than parsed out of SQL. */
async function createdTables(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select<{ name: string }[]>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  );
  return rows.map((row) => row.name);
}

describe("Clear All Data", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
  });

  afterEach(() => {
    teardown();
  });

  it("wipes every table the real schema creates", async () => {
    const tables = await createdTables();
    expect(tables.length).toBeGreaterThan(0);
    // _schema_meta is wiped too, so the two sets must match exactly: wiping less
    // would leave data behind, wiping more would delete something the schema
    // does not own.
    expect(new Set([...WIPED_TABLES])).toEqual(new Set(tables));
  });

  it("has no duplicates", () => {
    expect(new Set(WIPED_TABLES).size).toBe(WIPED_TABLES.length);
  });

  it.each([
    ["time_blocks", "tasks"],
    ["time_blocks", "categories"],
    ["sessions", "tasks"],
    ["sessions", "categories"],
  ])("deletes %s before its parent %s", (child, parent) => {
    expect(WIPED_TABLES.indexOf(child as never)).toBeLessThan(
      WIPED_TABLES.indexOf(parent as never),
    );
  });
});
