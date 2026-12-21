import Database from "@tauri-apps/plugin-sql";

/**
 * The one seam between the data layer and a SQLite connection.
 *
 * Everything under `lib/db` talks to this shape and nothing else. Production
 * uses the Tauri SQL plugin adapter below; tests swap in a real-SQLite adapter
 * (see `test/helpers/real-db.ts`) so the SQL we ship is the SQL we test.
 *
 * ADR 0001 records why this indirection exists. Do not "simplify" it away by
 * importing the plugin directly in the data layer.
 */
export interface DbDriver {
  execute(
    sql: string,
    params?: unknown[],
  ): Promise<{ lastInsertId?: number; rowsAffected?: number }>;
  select<T>(sql: string, params?: unknown[]): Promise<T>;
}

export type DbDriverFactory = () => Promise<DbDriver>;

const DB_NAME = import.meta.env.DEV
  ? "sqlite:Kairos-Pomodoro-dev.db"
  : "sqlite:Kairos-Pomodoro.db";

let factory: DbDriverFactory | null = null;
let driver: DbDriver | null = null;
let driverPromise: Promise<DbDriver> | null = null;

async function createTauriDriver(): Promise<DbDriver> {
  const connection = await Database.load(DB_NAME);
  // Wait up to 10s for locks instead of failing immediately with SQLITE_BUSY.
  await connection.execute("PRAGMA busy_timeout = 10000");
  return {
    execute: (sql, params) => connection.execute(sql, params),
    select: <T>(sql: string, params?: unknown[]) =>
      connection.select<T>(sql, params),
  };
}

/**
 * Replace the driver factory. Tests call this; production never does.
 * Passing null restores the Tauri adapter and drops the cached connection.
 */
export function setDriverFactory(next: DbDriverFactory | null): void {
  factory = next;
  driver = null;
  driverPromise = null;
}

export async function getDriver(): Promise<DbDriver> {
  if (driver) return driver;

  // Several pages load data with Promise.all during startup. Share the
  // in-flight connection load so those callers cannot open multiple SQLite
  // connections to the same file and contend for the write lock.
  if (!driverPromise) {
    const create = factory ?? createTauriDriver;
    driverPromise = create()
      .then((created) => {
        driver = created;
        return created;
      })
      .catch((error) => {
        driverPromise = null;
        throw error;
      });
  }

  return driverPromise;
}
