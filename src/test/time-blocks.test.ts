import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addTask,
  getTimeBlock,
  getWeekTimeBlocks,
  startSession,
} from "@/lib/db";
import {
  addTimeBlock,
  deleteTimeBlock,
  markTimeBlockCompleted,
  updateTimeBlock,
} from "@/lib/db/time-blocks";
import { installRealDb } from "@/test/helpers/real-db";

const IN_WEEK = {
  start_time: "2026-07-03 09:00:00",
  end_time: "2026-07-03 09:25:00",
};

describe("time-blocks repository against real SQLite", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
  });

  afterEach(() => {
    teardown();
  });

  it("inserts a block and reads it back", async () => {
    const taskId = await addTask("Report", 1);

    const id = await addTimeBlock({
      title: "Deep work",
      ...IN_WEEK,
      task_id: taskId,
      color: "#c2652a",
    });

    expect(await getTimeBlock(id)).toMatchObject({
      id,
      title: "Deep work",
      task_id: taskId,
      color: "#c2652a",
      completed: 0,
    });
  });

  it("stores omitted optional fields as null", async () => {
    const id = await addTimeBlock({ title: null, ...IN_WEEK });

    expect(await getTimeBlock(id)).toMatchObject({
      title: null,
      task_id: null,
      category_id: null,
      color: null,
      session_id: null,
    });
  });

  it("updates only the fields provided", async () => {
    const id = await addTimeBlock({ title: "Original", ...IN_WEEK });

    await updateTimeBlock(id, { title: "Renamed" });

    const block = await getTimeBlock(id);
    expect(block?.title).toBe("Renamed");
    expect(block?.start_time).toBe(IN_WEEK.start_time);
  });

  it("changes nothing when given an empty update", async () => {
    const id = await addTimeBlock({ title: "Original", ...IN_WEEK });

    await updateTimeBlock(id, {});

    expect((await getTimeBlock(id))?.title).toBe("Original");
  });

  it("links a real session to the block", async () => {
    const sessionId = await startSession(null, "work");
    const id = await addTimeBlock({ title: null, ...IN_WEEK });

    await updateTimeBlock(id, { session_id: sessionId });

    expect((await getTimeBlock(id))?.session_id).toBe(sessionId);
  });

  it("deletes by id", async () => {
    const id = await addTimeBlock({ title: null, ...IN_WEEK });

    await deleteTimeBlock(id);

    expect(await getTimeBlock(id)).toBeNull();
  });

  it("rejects an end before the start and writes nothing", async () => {
    await expect(
      addTimeBlock({
        title: null,
        start_time: "2026-07-03 10:00:00",
        end_time: "2026-07-03 09:00:00",
      }),
    ).rejects.toThrow("end_time must be after start_time");

    expect(await getWeekTimeBlocks("2026-07-01", "2026-07-07")).toHaveLength(0);
  });

  it("returns only the week's blocks with the joined task name", async () => {
    const taskId = await addTask("Report", 1);
    const inWeek = await addTimeBlock({
      title: "In week",
      ...IN_WEEK,
      task_id: taskId,
    });
    await addTimeBlock({
      title: "Other week",
      start_time: "2026-08-03 09:00:00",
      end_time: "2026-08-03 09:25:00",
    });

    const blocks = await getWeekTimeBlocks("2026-07-01", "2026-07-07");

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      id: inWeek,
      task_name: "Report",
      task_id: taskId,
    });
  });

  it("marks a block completed", async () => {
    const id = await addTimeBlock({ title: null, ...IN_WEEK });

    await markTimeBlockCompleted(id, true);

    expect((await getTimeBlock(id))?.completed).toBe(1);
  });
});
