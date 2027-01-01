import type { PGlite } from "@electric-sql/pglite";
import { cookies } from "next/headers";
import { getDb as localDb, openDb } from "../lib/db.ts";

/** Vercel keeps no files between visits, so the hosted demo gives each visitor a private, temporary database in memory. */
export const HOSTED = Boolean(process.env.VERCEL);
export const VISITOR_COOKIE = "workspace";
const KEEP_OPEN = 3; // each one uses about 250 MB

const shared = globalThis as unknown as { crmEmpty?: Promise<PGlite>; crmVisitors?: Map<string, Promise<PGlite>> };
const visitors: Map<string, Promise<PGlite>> = (shared.crmVisitors ??= new Map());

/** Pass change = true from anything that writes. */
export async function getDb(change = false): Promise<PGlite> {
  if (!HOSTED) return localDb();
  const id = (await cookies()).get(VISITOR_COOKIE)?.value;
  if (!id) {
    // First visit, or a search bot: show an empty workspace that nobody can write to.
    if (change) throw new Error("This demo needs cookies to keep your sheets separate from other visitors. Allow cookies and try again");
    return (shared.crmEmpty ??= openDb());
  }
  const db = visitors.get(id) ?? openDb();
  visitors.delete(id);
  visitors.set(id, db); // most recently used goes last
  db.catch(() => visitors.delete(id));
  for (const [old, oldDb] of visitors) {
    if (visitors.size <= KEEP_OPEN) break;
    visitors.delete(old);
    void oldDb.then((d) => d.close()).catch(() => {});
  }
  return db;
}
