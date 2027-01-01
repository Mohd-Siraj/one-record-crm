import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

/** The few database calls the app needs, so it can run on PGlite or on a hosted Postgres. */
export interface Tx {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<unknown>;
}
export interface Db extends Tx { transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> }

/** Opens Postgres (in-process) and applies the schema. Omit dataDir for a throwaway database. */
export async function openDb(dataDir?: string): Promise<PGlite> {
  if (dataDir) mkdirSync(path.dirname(dataDir), { recursive: true });
  const db = new PGlite(dataDir);
  await db.exec(readFileSync(path.join(process.cwd(), "lib/schema.sql"), "utf8"));
  return db;
}

const shared = globalThis as unknown as { crmDb?: Promise<PGlite> };
/** One connection for the whole app: PGlite allows a single process per data folder. */
export function getDb(): Promise<PGlite> {
  return (shared.crmDb ??= openDb(process.env.CRM_DATA_DIR ?? path.join(process.cwd(), ".data/crm")).catch((e) => {
    shared.crmDb = undefined;
    throw e;
  }));
}
