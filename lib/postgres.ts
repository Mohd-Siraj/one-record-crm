import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import type { Db, Tx } from "./db.ts";

export const KEEP_DAYS = 7;
const shared = globalThis as unknown as { crmPool?: pg.Pool };
const ready = new Set<string>(); // workspaces this server has already set up

/** A hosted Postgres, split into one private schema per workspace so visitors never see each other's sheets. */
export async function openWorkspace(url: string, id: string): Promise<Db> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Unknown workspace"); // the id becomes part of a schema name
  const schema = `w_${id.replaceAll("-", "")}`;
  if (!shared.crmPool) {
    shared.crmPool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000 });
    shared.crmPool.on("error", (e) => console.error("Idle database connection lost", e.message)); // the next query opens a new one
  }
  const pool = shared.crmPool;

  async function inside<T>(work: (tx: Tx) => Promise<T>, lock: boolean): Promise<T> {
    const client = await pool.connect();
    let broken = false;
    try {
      // "set local" ends with the transaction, so a shared connection never carries over to another visitor.
      await client.query(`begin; set local search_path to ${schema};${lock ? ` select pg_advisory_xact_lock(hashtext('${schema}'));` : ""}`);
      const tx: Tx = {
        query: async <R>(sql: string, params?: unknown[]) => ({ rows: (await client.query(sql, params)).rows as R[] }),
        exec: (sql) => client.query(sql),
      };
      const result = await work(tx);
      await client.query("commit");
      return result;
    } catch (e) {
      await client.query("rollback").catch(() => { broken = true; });
      throw e;
    } finally {
      client.release(broken);
    }
  }
  const db: Db = {
    query: (sql, params) => inside((tx) => tx.query(sql, params), false),
    exec: (sql) => inside((tx) => tx.exec(sql), false),
    transaction: (work) => inside(work, true), // one change at a time per workspace
  };
  if (!ready.has(schema)) {
    await inside(async (tx) => {
      await tx.exec("select pg_advisory_xact_lock(4217); create table if not exists public.workspaces (name text primary key, created_at timestamptz not null default now())");
      const isNew = (await tx.query("insert into public.workspaces (name) values ($1) on conflict do nothing returning name", [schema])).rows.length > 0;
      if (!isNew) return;
      await tx.exec(`create schema ${schema}; ${readFileSync(path.join(process.cwd(), "lib/schema.sql"), "utf8")}`);
      // Old workspaces are cleared a few at a time. Their cookies have expired by then.
      const old = await tx.query<{ name: string }>("delete from public.workspaces where name in (select name from public.workspaces where created_at < now() - make_interval(days => $1) order by created_at limit 5 for update skip locked) returning name", [KEEP_DAYS + 1]);
      for (const { name } of old.rows) await tx.exec(`drop schema if exists ${pg.escapeIdentifier(name)} cascade`);
    }, true);
    ready.add(schema);
  }
  return db;
}
