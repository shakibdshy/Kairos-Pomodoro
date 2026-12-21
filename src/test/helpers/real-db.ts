import { DatabaseSync } from "node:sqlite";
import { initDb } from "@/lib/db";
import { type DbDriver, setDriverFactory } from "@/lib/db/driver";

/**
 * Bind a positional parameter array against SQL that uses `$1`-style
 * placeholders.
 *
 * `node:sqlite` treats `$1` as a *named* parameter rather than positional
 * index 1, so an array does not bind. Building the `{ $1: … }` object keeps the
 * SQL string itself untouched: production runs exactly the statement the test
 * runs, only the binding mechanism differs. The data layer uses `$N`
 * exclusively (no bare `?`, no dynamic IN lists), which is what makes this safe.
 */
function toNamedBinding(params: unknown[]): unknown[] {
  if (params.length === 0) return [];
  const named: Record<string, unknown> = {};
  for (let i = 0; i < params.length; i++) {
    const value = params[i];
    named[`$${i + 1}`] = value === undefined ? null : value;
  }
  return [named];
}

/**
 * Point the data layer at a real, in-memory SQLite database and run the real
 * schema and migrations against it. Returns a teardown that restores the Tauri
 * driver and closes the connection.
 *
 * Requires Node >= 22.5 for `node:sqlite`; CI pins a Node version for this.
 */
export async function installRealDb(): Promise<() => void> {
  const db = new DatabaseSync(":memory:");

  const driver: DbDriver = {
    async execute(sql, params = []) {
      const statement = db.prepare(sql);
      const result = statement.run(...(toNamedBinding(params) as never[]));
      return {
        lastInsertId: Number(result.lastInsertRowid),
        rowsAffected: Number(result.changes),
      };
    },
    async select<T>(sql: string, params: unknown[] = []): Promise<T> {
      const statement = db.prepare(sql);
      return statement.all(...(toNamedBinding(params) as never[])) as T;
    },
  };

  setDriverFactory(async () => driver);
  await initDb();

  return () => {
    setDriverFactory(null);
    db.close();
  };
}
