import { afterEach, describe, expect, it } from "vitest";
import { addTask, getTasks } from "@/lib/db";
import { type DbDriver, setDriverFactory } from "@/lib/db/driver";
import { getDb, withSerializedWrite } from "@/lib/db/schema";
import { installRealDb } from "@/test/helpers/real-db";

afterEach(() => {
  setDriverFactory(null);
});

describe("database driver", () => {
  it("shares one in-flight driver across concurrent callers", async () => {
    let created = 0;
    const driver: DbDriver = {
      execute: async () => ({}),
      select: async <T>(): Promise<T> => [] as unknown as T,
    };
    setDriverFactory(async () => {
      created += 1;
      return driver;
    });

    const drivers = await Promise.all([getDb(), getDb(), getDb()]);

    expect(drivers[0]).toBe(driver);
    expect(drivers[1]).toBe(driver);
    expect(drivers[2]).toBe(driver);
    expect(created).toBe(1);
  });

  it("serializes overlapping multi-statement writes", async () => {
    const driver: DbDriver = {
      execute: async () => ({}),
      select: async <T>(): Promise<T> => [] as unknown as T,
    };
    setDriverFactory(async () => driver);

    let releaseFirst!: () => void;
    const firstFinished = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let secondStarted = false;

    const first = withSerializedWrite(async () => {
      await firstFinished;
    });
    const second = withSerializedWrite(async () => {
      secondStarted = true;
    });

    await Promise.resolve();
    expect(secondStarted).toBe(false);
    releaseFirst();
    await Promise.all([first, second]);
    expect(secondStarted).toBe(true);
  });
});

describe("autocommit writes", () => {
  it("makes a serialized write observable in the rows", async () => {
    const teardown = await installRealDb();

    try {
      const taskId = await addTask("Original name", 1);

      await withSerializedWrite(async (db) => {
        await db.execute("UPDATE tasks SET name = $1 WHERE id = $2", [
          "Renamed",
          taskId,
        ]);
      });

      const tasks = await getTasks();
      expect(tasks.find((task) => task.id === taskId)?.name).toBe("Renamed");
    } finally {
      teardown();
    }
  });
});
