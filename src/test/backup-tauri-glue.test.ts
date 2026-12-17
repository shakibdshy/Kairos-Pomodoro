import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dialog = vi.hoisted(() => ({ open: vi.fn(), save: vi.fn() }));
const fs = vi.hoisted(() => ({ writeFile: vi.fn(), readTextFile: vi.fn() }));
const path = vi.hoisted(() => ({ appDataDir: vi.fn(), join: vi.fn() }));

vi.mock("@tauri-apps/plugin-dialog", () => dialog);
vi.mock("@tauri-apps/plugin-fs", () => fs);
vi.mock("@tauri-apps/api/path", () => path);

import { exportBackup, importBackup } from "@/lib/backup";
import { addTask, getDb, getPresets, getTasks } from "@/lib/db";
import { setDriverFactory } from "@/lib/db/driver";
import { installRealDb } from "@/test/helpers/real-db";

/**
 * The desktop APIs behind export/import — the file dialog, the app data
 * directory, and the fs write that carries the pre-restore snapshot — are
 * mocked here so `importBackup` and `exportBackup` actually run. Everything
 * below the module boundary is real: real SQLite, real schema, real ordering.
 *
 * What this cannot cover is the capability file itself (the `$APPDATA` scope);
 * a unit test can prove the app asks for the right path, not that Tauri grants
 * it. That needs the packaged app.
 */

const APP_DATA = "/app-data";
const EXPORT_PATH = "/desktop/kairos-backup.json";

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

const taskNames = async () =>
  (await getTasks()).map((task) => task.name).sort();

/**
 * Models the fs capability rather than accepting anything: the save dialog
 * grants a one-off write to the file the user picked, and the capability file
 * grants $APPDATA — nothing else is writable. A permissive mock here would let
 * a snapshot written to the wrong directory pass unnoticed, which is one of the
 * failures this file exists to catch.
 */
function assertInScope(target: string): void {
  const allowed = target.startsWith(`${APP_DATA}/`) || target === EXPORT_PATH;
  if (!allowed) throw new Error(`forbidden path: ${target}`);
}

describe("backup against the desktop APIs", () => {
  let teardown: () => void;
  let files: Map<string, Uint8Array>;

  beforeEach(async () => {
    // isTauri() only checks for this marker.
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    files = new Map();

    dialog.save.mockResolvedValue(EXPORT_PATH);
    dialog.open.mockResolvedValue(EXPORT_PATH);
    path.appDataDir.mockResolvedValue(APP_DATA);
    path.join.mockImplementation(async (...parts: string[]) => parts.join("/"));
    fs.writeFile.mockImplementation(
      async (target: string, data: Uint8Array) => {
        assertInScope(target);
        files.set(target, data);
      },
    );
    fs.readTextFile.mockImplementation(async (target: string) => {
      const bytes = files.get(target);
      if (!bytes) throw new Error(`No such file: ${target}`);
      return decode(bytes);
    });

    teardown = await installRealDb();
  });

  afterEach(() => {
    teardown();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    vi.restoreAllMocks();
  });

  it("exports a file that the import path can read back", async () => {
    await addTask("Keep me", 2);

    const exported = await exportBackup();

    expect(exported).toMatchObject({ ok: true, path: EXPORT_PATH });
    expect(files.has(EXPORT_PATH)).toBe(true);

    const restored = await importBackup();

    expect(restored.ok).toBe(true);
    expect(restored.counts?.tasks).toBe(1);
    expect(await taskNames()).toEqual(["Keep me"]);
  });

  it("takes its snapshot before it replaces anything", async () => {
    await addTask("Keep me", 2);
    await exportBackup(); // the payload holds one task
    await addTask("Added after export", 1); // the live database holds two

    const snapshotted: string[][] = [];
    fs.writeFile.mockImplementation(
      async (target: string, data: Uint8Array) => {
        assertInScope(target);
        files.set(target, data);
        if (target.startsWith(`${APP_DATA}/kairos-pre-restore-`)) {
          const payload = JSON.parse(decode(data));
          snapshotted.push(
            payload.data.tasks.map((task: { name: string }) => task.name),
          );
        }
      },
    );

    const restored = await importBackup();

    expect(restored.ok).toBe(true);
    // Seeing both tasks proves the snapshot was written before the wipe, not
    // reconstructed from the restored rows afterwards.
    expect(snapshotted).toHaveLength(1);
    expect([...snapshotted[0]].sort()).toEqual([
      "Added after export",
      "Keep me",
    ]);
    expect(await taskNames()).toEqual(["Keep me"]);
  });

  it("reports the snapshot path the app data directory produced", async () => {
    await addTask("Keep me", 1);
    await exportBackup();

    const restored = await importBackup();

    expect(restored.snapshotPath).toMatch(
      new RegExp(`^${APP_DATA}/kairos-pre-restore-.+\\.json$`),
    );
    expect(path.appDataDir).toHaveBeenCalled();
    // The snapshot must be a real file, not just a reported path.
    expect(files.has(restored.snapshotPath as string)).toBe(true);
  });

  it("refuses a payload it cannot restore and changes nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await addTask("Keep me", 1);
    await exportBackup();
    const before = await getTasks();

    // Replace the exported file with one that parses but restores nothing.
    files.set(EXPORT_PATH, encode(JSON.stringify({ app: "kairos", data: {} })));

    const restored = await importBackup();

    expect(restored.ok).toBe(false);
    expect(restored.problems?.length).toBeGreaterThan(0);
    expect(await getTasks()).toEqual(before);
  });

  it("changes nothing when the snapshot cannot be written", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await addTask("Keep me", 1);
    await exportBackup();
    await addTask("Added after export", 1);
    const before = await taskNames();

    // A wrong fs scope or path helper surfaces here. The restore must stop
    // before deleting anything, and say so rather than claiming partial damage.
    fs.writeFile.mockRejectedValue(new Error("fs scope denied"));

    const restored = await importBackup();

    expect(restored.ok).toBe(false);
    expect(restored.error).toContain("Nothing was changed");
    expect(await taskNames()).toEqual(before);
  });

  it("says the restore may be partial when it fails after the wipe starts", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await addTask("Keep me", 1);
    await exportBackup();
    const before = await taskNames();

    // Refuse the task delete. The wipe runs in reverse dependency order, so
    // tables earlier in that order have already been emptied by this point.
    const installed = await getDb();
    setDriverFactory(async () => ({
      execute: async (sql: string, params?: unknown[]) => {
        if (/^\s*DELETE\s+FROM\s+tasks/i.test(sql)) {
          throw new Error("disk I/O error");
        }
        return installed.execute(sql, params);
      },
      select: (sql: string, params?: unknown[]) =>
        installed.select(sql, params) as Promise<never>,
    }));

    const restored = await importBackup();

    expect(restored.ok).toBe(false);
    expect(restored.error).toContain("partly restored");
    expect(restored.snapshotPath).toBeDefined();
    // Genuinely partial: presets are gone, tasks survived.
    expect(await getPresets()).toHaveLength(0);
    expect(await taskNames()).toEqual(before);
  });

  it("writes the snapshot only under the app data directory", async () => {
    // The capability grants $APPDATA and nothing else, so a snapshot aimed
    // anywhere else must be refused and must fail closed rather than write the
    // safety net somewhere Tauri will not allow it to be read back from.
    vi.spyOn(console, "error").mockImplementation(() => {});
    await addTask("Keep me", 1);
    await exportBackup();
    const before = await taskNames();

    path.appDataDir.mockResolvedValue("/not-granted");

    const restored = await importBackup();

    expect(restored.ok).toBe(false);
    expect(restored.error).toContain("Nothing was changed");
    expect(await taskNames()).toEqual(before);
  });
});
