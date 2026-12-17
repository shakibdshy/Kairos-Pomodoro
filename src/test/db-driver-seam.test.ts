import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addTask,
  finishSession,
  getTodaySessions,
  startSession,
} from "@/lib/db";
import { installRealDb } from "@/test/helpers/real-db";

describe("data layer against real SQLite", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
  });

  afterEach(() => {
    teardown();
  });

  it("round-trips a finished session through the real schema", async () => {
    const taskId = await addTask("Write the seam", 1);
    const sessionId = await startSession(
      taskId,
      "work",
      null,
      "write the seam",
    );
    await finishSession(sessionId, 1500, "focused", "notes from the session");

    const today = await getTodaySessions();

    expect(today).toHaveLength(1);
    expect(today[0]).toMatchObject({
      id: sessionId,
      task_id: taskId,
      task_name: "Write the seam",
      phase: "work",
      duration_sec: 1500,
      completed: 1,
      mood: "focused",
      notes: "notes from the session",
      intention: "write the seam",
    });
  });
});
