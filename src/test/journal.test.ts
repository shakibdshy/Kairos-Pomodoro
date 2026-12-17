import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addJournalEntry,
  deleteJournalEntry,
  getJournalEntries,
  updateJournalEntry,
} from "@/lib/db";
import { installRealDb } from "@/test/helpers/real-db";

describe("journal repository against real SQLite", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
  });

  afterEach(() => {
    teardown();
  });

  it("adds an entry with today's date by default", async () => {
    const id = await addJournalEntry("Morning reflection");

    const entries = await getJournalEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ id, content: "Morning reflection" });

    // Computed independently of the repository: the local calendar date. A
    // UTC or yesterday default would fail this, which a shape check would not.
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    expect(entries[0].date).toBe(`${now.getFullYear()}-${month}-${day}`);
  });

  it("accepts an explicit date", async () => {
    const id = await addJournalEntry("Backdated", "2025-01-15");

    const entries = await getJournalEntries();
    expect(entries[0]).toMatchObject({ id, date: "2025-01-15" });
  });

  it("updates content in place", async () => {
    const id = await addJournalEntry("First draft");

    await updateJournalEntry(id, "Updated content");

    const entries = await getJournalEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].content).toBe("Updated content");
  });

  it("deletes by id", async () => {
    const id = await addJournalEntry("Gone soon");

    await deleteJournalEntry(id);

    expect(await getJournalEntries()).toHaveLength(0);
  });

  it("orders newest date first", async () => {
    await addJournalEntry("Earlier", "2026-07-03");
    await addJournalEntry("Later", "2026-07-05");

    const entries = await getJournalEntries();

    expect(entries[0].date).toBe("2026-07-05");
    expect(entries[1].date).toBe("2026-07-03");
  });

  it("filters to a date range", async () => {
    await addJournalEntry("In range", "2026-07-02");
    await addJournalEntry("Out of range", "2026-07-05");

    const entries = await getJournalEntries("2026-07-01", "2026-07-03");

    expect(entries).toHaveLength(1);
    expect(entries[0].date).toBe("2026-07-02");
  });
});
