import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SessionService } from "@/features/timer/session-service";
import {
  abandonSession,
  closeSession,
  getSessions,
  reconcileStaleSessions,
  startSession,
} from "@/lib/db";
import { installRealDb } from "@/test/helpers/real-db";

describe("session lifecycle against real SQLite", () => {
  let teardown: () => void;

  beforeEach(async () => {
    teardown = await installRealDb();
  });

  afterEach(() => {
    teardown();
  });

  it("records a skipped session as one started-but-not-completed row", async () => {
    const sessionId = await startSession(null, "work", null, "skipped");

    await SessionService.end(sessionId, 420, false);

    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      id: sessionId,
      duration_sec: 420,
      completed: 0,
    });
    expect(sessions[0].ended_at).not.toBeNull();
  });

  it("records a session skipped after its countdown as completed", async () => {
    const sessionId = await startSession(null, "work");

    await closeSession(sessionId, 1500, true);

    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].completed).toBe(1);
  });

  it("discards an abandoned session entirely", async () => {
    const sessionId = await startSession(null, "work");

    await abandonSession(sessionId);

    expect(await getSessions()).toHaveLength(0);
  });

  it("sweeps rows stranded by an unclean exit", async () => {
    const stranded = await startSession(null, "work");
    const ended = await startSession(null, "another");
    await closeSession(ended, 60, false);

    expect(await reconcileStaleSessions()).toBe(1);

    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].id).toBe(ended);
    expect(sessions.some((s) => s.id === stranded)).toBe(false);
  });
});
