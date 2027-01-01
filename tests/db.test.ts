import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { openDb } from "../lib/db.ts";

let db: PGlite;
beforeAll(async () => { db = await openDb(); }, 60_000);
afterAll(() => db?.close());

it("refuses an approved import with no approver", async () => {
  await expect(db.query("insert into imports (id, status) values ('i1', 'approved')")).rejects.toThrow(/check/);
  await db.query("insert into imports (id, status, approved_by, approved_at) values ('i2', 'approved', 'Owner A', now())");
});
it("refuses consent on someone who opted out", async () => {
  await expect(db.query("insert into contacts (id, name, consent, opted_out) values ('ct_1', 'A', 'yes', true)")).rejects.toThrow(/check/);
});
