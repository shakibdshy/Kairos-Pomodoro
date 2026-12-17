import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addLoggedSession,
  addTask,
  deleteSession,
  getSessions,
  updateLoggedSession,
} from "@/lib/db";
import { installRealDb } from "@/test/helpers/real-db";

describe("logged-session (time-block → session) against real SQLite", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
  });

  afterEach(() => {
    teardown();
  });

  it("logs an explicit-timestamp completed session", async () => {
    const taskId = await addTask("Report", 1);

    const id = await addLoggedSession({
      taskId,
      phase: "work",
      startedAt: "2026-07-05 12:30:00",
      endedAt: "2026-07-05 13:30:00",
      durationSec: 3600,
      intention: "Deep work",
    });

    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      id,
      task_id: taskId,
      phase: "work",
      started_at: "2026-07-05 12:30:00",
      ended_at: "2026-07-05 13:30:00",
      duration_sec: 3600,
      completed: 1,
      intention: "Deep work",
    });
  });

  it("rewrites times and duration on update", async () => {
    const taskId = await addTask("Report", 1);
    const id = await addLoggedSession({
      taskId,
      phase: "work",
      startedAt: "2026-07-05 12:30:00",
      endedAt: "2026-07-05 13:30:00",
      durationSec: 3600,
    });

    await updateLoggedSession(id, {
      taskId,
      startedAt: "2026-07-05 13:00:00",
      endedAt: "2026-07-05 14:30:00",
      durationSec: 5400,
      intention: "Edited",
    });

    const sessions = await getSessions();
    expect(sessions[0]).toMatchObject({
      started_at: "2026-07-05 13:00:00",
      ended_at: "2026-07-05 14:30:00",
      duration_sec: 5400,
      intention: "Edited",
    });
  });

  it("never records a negative duration on update", async () => {
    const taskId = await addTask("Report", 1);
    const id = await addLoggedSession({
      taskId,
      phase: "work",
      startedAt: "2026-07-05 12:30:00",
      endedAt: "2026-07-05 13:30:00",
      durationSec: 3600,
    });

    await updateLoggedSession(id, {
      taskId,
      startedAt: "2026-07-05 13:00:00",
      endedAt: "2026-07-05 12:00:00",
      durationSec: -1800,
    });

    expect((await getSessions())[0].duration_sec).toBe(0);
  });

  it("deletes by id", async () => {
    const taskId = await addTask("Report", 1);
    const id = await addLoggedSession({
      taskId,
      phase: "work",
      startedAt: "2026-07-05 12:30:00",
      endedAt: "2026-07-05 13:30:00",
      durationSec: 3600,
    });

    await deleteSession(id);

    expect(await getSessions()).toHaveLength(0);
  });
});
