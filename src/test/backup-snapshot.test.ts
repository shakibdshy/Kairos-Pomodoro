import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BACKUP_APP_ID,
  BACKUP_FORMAT_VERSION,
  BACKUP_SCHEMA_VERSION,
  restoreBackupPayload,
} from "@/lib/backup";
import { addTask, getTasks } from "@/lib/db";
import { installRealDb } from "@/test/helpers/real-db";

function payloadWith(data: Record<string, unknown[]>): Record<string, unknown> {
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
      ...data,
    },
  };
}

/** Records what the restore asked to be snapshotted, standing in for the file. */
function recordingSnapshot(path = "/app-data/kairos-pre-restore.json") {
  const calls: string[] = [];
  const writeSnapshot = async (json: string) => {
    calls.push(json);
    return path;
  };
  return { calls, writeSnapshot, path };
}

describe("restore snapshots existing data before it replaces anything", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
  });

  afterEach(() => {
    teardown();
  });

  it("captures the rows that existed before the restore and reports where", async () => {
    await addTask("Keep me", 2);
    const snapshot = recordingSnapshot();

    const result = await restoreBackupPayload(
      payloadWith({
        tasks: [{ id: 1, name: "Replacement", estimated_pomos: 1 }],
      }),
      { writeSnapshot: snapshot.writeSnapshot },
    );

    expect(result.ok).toBe(true);
    expect(result.snapshotPath).toBe(snapshot.path);
    expect(snapshot.calls).toHaveLength(1);

    // The snapshot must hold the pre-restore rows, proving it was taken before
    // the wipe rather than after it.
    const captured = JSON.parse(snapshot.calls[0]);
    expect(captured.data.tasks.map((t: { name: string }) => t.name)).toContain(
      "Keep me",
    );
  });

  it("produces a snapshot that itself restores cleanly", async () => {
    await addTask("Keep me", 2);
    const snapshot = recordingSnapshot();

    await restoreBackupPayload(
      payloadWith({
        tasks: [{ id: 1, name: "Replacement", estimated_pomos: 1 }],
      }),
      { writeSnapshot: snapshot.writeSnapshot },
    );

    // The app is now in the restored state; the snapshot should bring the
    // original task back through the same restore path.
    const back = await restoreBackupPayload(JSON.parse(snapshot.calls[0]));

    expect(back.problems ?? []).toEqual([]);
    expect(back.ok).toBe(true);
    const tasks = await getTasks();
    expect(tasks.map((t) => t.name)).toContain("Keep me");
  });

  it("never reports success when a row could not be restored", async () => {
    await addTask("Existing", 1);
    const snapshot = recordingSnapshot("/app-data/pre.json");

    // Validates (an integer task_id is well-formed) but violates the foreign
    // key: no task 999 exists in the payload, so the session cannot be saved.
    const result = await restoreBackupPayload(
      payloadWith({
        tasks: [{ id: 1, name: "Restored", estimated_pomos: 1 }],
        sessions: [
          {
            id: 5,
            task_id: 999,
            phase: "work",
            duration_sec: 60,
            completed: 1,
          },
        ],
      }),
      { writeSnapshot: snapshot.writeSnapshot },
    );

    expect(result.ok).toBe(false);
    expect(result.error).toContain("/app-data/pre.json");
    expect(result.counts?.tasks).toBe(1);
    expect(result.counts?.sessions).toBe(0);
    expect(result.skipped).toBe(1);
  });

  it("takes no snapshot and writes nothing when the payload is refused", async () => {
    await addTask("Existing", 1);
    const snapshot = recordingSnapshot();

    const result = await restoreBackupPayload(
      { app: BACKUP_APP_ID, data: {} },
      { writeSnapshot: snapshot.writeSnapshot },
    );

    expect(result.ok).toBe(false);
    expect(snapshot.calls).toHaveLength(0);
    expect((await getTasks()).map((t) => t.name)).toEqual(["Existing"]);
  });
});
