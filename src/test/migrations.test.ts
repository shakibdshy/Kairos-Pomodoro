import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { applyMigrations, readSchemaVersion } from "@/lib/db/schema";
import { installRealDb } from "@/test/helpers/real-db";

async function columnNames(table: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select<{ name: string }[]>(
    `PRAGMA table_info(${table})`,
  );
  return rows.map((row) => row.name);
}

describe("migrations against real SQLite", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
  });

  afterEach(() => {
    teardown();
  });

  it("does not advance the recorded version when a statement fails", async () => {
    const db = await getDb();
    const before = await readSchemaVersion(db);
    const target = before + 1;

    await expect(
      applyMigrations(db, {
        currentVersion: before,
        targetVersion: target,
        migrations: {
          [target]: [
            "ALTER TABLE tasks ADD COLUMN half_applied TEXT",
            "THIS IS NOT VALID SQL",
          ],
        },
      }),
    ).rejects.toThrow(/was not recorded/);

    // The failure must not be recorded as success, or the block is never retried.
    expect(await readSchemaVersion(db)).toBe(before);
  });

  it("re-running an already applied block is idempotent", async () => {
    const db = await getDb();
    const before = await readSchemaVersion(db);
    const target = before + 1;
    const plan = {
      targetVersion: target,
      migrations: { [target]: ["ALTER TABLE tasks ADD COLUMN twice TEXT"] },
    };

    await expect(
      applyMigrations(db, { ...plan, currentVersion: before }),
    ).resolves.toBe(target);

    // Replaying the same statement must not be treated as a failure.
    await expect(
      applyMigrations(db, { ...plan, currentVersion: before }),
    ).resolves.toBe(target);
    expect(await columnNames("tasks")).toContain("twice");
  });

  it("repairs a version that was recorded but never applied", async () => {
    const db = await getDb();
    const before = await readSchemaVersion(db);
    const target = before + 1;

    // Stamp the version without doing the work, which is what the previous
    // runner did whenever a statement failed.
    await db.execute(
      "INSERT OR REPLACE INTO _schema_meta (key, value) VALUES ('version', $1)",
      [String(target)],
    );
    expect(await columnNames("tasks")).not.toContain("repaired");

    const applied = await applyMigrations(db, {
      currentVersion: target,
      targetVersion: target,
      migrations: { [target]: ["ALTER TABLE tasks ADD COLUMN repaired TEXT"] },
      expectations: { [target]: [{ table: "tasks", column: "repaired" }] },
    });

    expect(applied).toBe(target);
    expect(await columnNames("tasks")).toContain("repaired");
  });

  it("refuses a database written by a newer build", async () => {
    const db = await getDb();

    await expect(
      applyMigrations(db, {
        currentVersion: 99,
        targetVersion: 5,
        migrations: {},
      }),
    ).rejects.toThrow(/newer than this build supports/);
  });
});
