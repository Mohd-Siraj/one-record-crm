import { cookies } from "next/headers";
import { getDb as localDb, type Db } from "../lib/db.ts";
import { openWorkspace } from "../lib/postgres.ts";

/** With DATABASE_URL set, the app is a public demo: every visitor gets a private workspace in that Postgres. */
export const HOSTED = Boolean(process.env.DATABASE_URL || process.env.VERCEL);
const EMPTY: Db = { query: async () => ({ rows: [] }), exec: async () => undefined, transaction: async () => { throw new Error("Nothing to change"); } };

/** Pass change = true from anything that writes. */
export async function getDb(change = false): Promise<Db> {
  if (!HOSTED) return localDb();
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. See Hosting in the README");
  const id = (await cookies()).get("workspace")?.value;
  if (id) return openWorkspace(process.env.DATABASE_URL, id);
  // First visit, or a search bot: nothing to show yet, so nothing is created.
  if (change) throw new Error("This demo needs cookies to keep your sheets separate from other visitors. Allow cookies and try again");
  return EMPTY;
}
