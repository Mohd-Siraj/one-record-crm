import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { openDb, type Db } from "../lib/db.ts";
import { companiesCsv, contactsCsv, reportMarkdown } from "../lib/export.ts";
import { openWorkspace } from "../lib/postgres.ts";
import { approve, decide, discardDraft, draftVersion, listCompanies, listContacts, listOpenSheets, loadWorkspace, openSheets, removeSheet, undoLatest, type Upload } from "../lib/store.ts";

const H = "Company,Website,Contact,Email,Owner,Consent,Opt out";
const sheet = (name: string, ...lines: string[]): Upload => ({ name, csv: [H, ...lines].join("\n") });
const url = process.env.TEST_DATABASE_URL; // optional: run the same tests on a real Postgres
let db: Db;
let close = async () => {};
// Starting Postgres is slow, so the tests share one and empty it each time.
beforeAll(async () => {
  if (url) { db = await openWorkspace(url, randomUUID()); return; }
  const lite = await openDb();
  db = lite;
  close = () => lite.close();
}, 60_000);
beforeEach(async () => { await db.exec("truncate imports, companies, contacts restart identity cascade"); });
afterAll(() => close());

async function ok(id: string) {
  const w = await loadWorkspace(db, true);
  await approve(db, "Tester", { id, version: await draftVersion(db), openQuestions: w.plan.reviews.length, decisions: w.decisions.length });
}
const ids = async () => Object.fromEntries((await listCompanies(db)).map((c) => [c.name, c.id]));

it("writes nothing until a named person approves", async () => {
  const id = await openSheets(db, [sheet("a", "Acme,acme.com,A B,a@acme.com,,yes,")]);
  expect(await listCompanies(db)).toHaveLength(0);
  await expect(approve(db, " ", { id, version: "", openQuestions: 0, decisions: 0 })).rejects.toThrow(/name/);
  expect(await listCompanies(db)).toHaveLength(0);
  await ok(id);
  expect(await listCompanies(db)).toHaveLength(1);
  expect(await listContacts(db)).toMatchObject([{ company: "Acme", can_email: true }]);
});

it("refuses approval when the answers changed after the page was shown", async () => {
  const id = await openSheets(db, [sheet("a", "PwC,pwc.in,,,,,", "PricewaterhouseCoopers,pwc.in,,,,,")]);
  const { plan } = await loadWorkspace(db, true);
  await decide(db, { ...plan.reviews[0]!, verdict: "same" }, "Other");
  await expect(approve(db, "Tester", { id, version: await draftVersion(db), openQuestions: 1, decisions: 0 })).rejects.toThrow(/changed/);
});

it("keeps IDs across imports, and undo restores the merged ID", async () => {
  await ok(await openSheets(db, [sheet("a", "PwC,pwc.in,,,,,", "PricewaterhouseCoopers,,,,,,")]));
  const before = await ids();
  expect(Object.keys(before)).toHaveLength(2);

  const second = await openSheets(db, [sheet("a", "PwC India,pwc.in,,,,,")]);
  const { records } = await loadWorkspace(db, true);
  await decide(db, { kind: "company", a: records[0]!.id, b: records[1]!.id, verdict: "same" }, "Tester");
  await ok(second);
  const merged = await listCompanies(db);
  expect(merged).toHaveLength(1);
  expect(merged[0]!.id).toBe(before.PwC);
  const old = await db.query<{ merged_into: string }>("select merged_into from companies where id = $1", [before.PricewaterhouseCoopers]);
  expect(old.rows[0]!.merged_into).toBe(before.PwC);

  await undoLatest(db);
  expect(await ids()).toEqual(before);
  await discardDraft(db);
  expect((await loadWorkspace(db, true)).plan.companies).toHaveLength(2);
});

it("gives a split record its own ID and then keeps it", async () => {
  const id = await openSheets(db, [sheet("a", "Acme,acme.com,,,,,", "Acme,acme.com,,,,,")]);
  await ok(id);
  await undoLatest(db);
  const { records } = await loadWorkspace(db, true);
  await decide(db, { kind: "company", a: records[0]!.id, b: records[1]!.id, verdict: "different" }, "Tester");
  await ok(id);
  const split = (await listCompanies(db)).map((c) => c.id);
  expect(new Set(split).size).toBe(2);
  await ok(await openSheets(db, [sheet("b", "Zeta,zeta.com,,,,,")]));
  expect((await listCompanies(db)).filter((c) => c.name === "Acme").map((c) => c.id)).toEqual(split);
});

it("holds a contact whose possible duplicate opted out, and respects a company opt-out", async () => {
  await ok(await openSheets(db, [sheet("a", "Acme,acme.com,A B,a@acme.com,,yes,", "Acme,acme.com,A B,a2@acme.com,,yes,yes", "Zeta,zeta.com,C D,c@zeta.com,,yes,", "Zeta,zeta.com,,,,,yes")]));
  const all = await listContacts(db);
  expect(all).toHaveLength(3);
  expect(all.find((c) => c.email === "a@acme.com")).toMatchObject({ on_hold: true, can_email: false });
  expect(all.find((c) => c.name === "C D")).toMatchObject({ opted_out: false, can_email: false });
});

it("exports safe CSVs and a report", async () => {
  await ok(await openSheets(db, [sheet("a", '"=HYPERLINK(""x"")",acme.com,A B,a@acme.com,,yes,', "PwC,pwc.in,,,,,", "PricewaterhouseCoopers,pwc.in,,,,,")]));
  expect(companiesCsv(await listCompanies(db))).toContain("'=HYPERLINK");
  expect(contactsCsv(await listContacts(db))).toContain("can_email");
  expect(reportMarkdown(await loadWorkspace(db, false))).toContain("a row 3");
});

const names = async () => (await listOpenSheets(db)).map((s) => s.name);

it("adds a sheet while questions are open, keeps the answers and compares across sheets", async () => {
  const id = await openSheets(db, [sheet("a", "PwC,pwc.in,,,,,", "PricewaterhouseCoopers,pwc.in,,,,,", "Zeta,zeta.com,,,,,", "Zeta Labs,zeta.com,,,,,")]);
  const first = await loadWorkspace(db, true);
  await decide(db, { ...first.plan.reviews[0]!, verdict: "same" }, "Tester");
  const openBefore = (await loadWorkspace(db, true)).plan.reviews.length;
  expect(await openSheets(db, [sheet("b", "Coin DCX,coindcx.com,,,,,", "Neblio,coindcx.com,,,,,", "PwC,pwc.in,,,,,")])).toBe(id);
  const w = await loadWorkspace(db, true);
  expect(await names()).toEqual(["a", "b"]);
  expect(w.decisions).toHaveLength(1);
  expect(w.plan.reviews).toHaveLength(openBefore + 1);
  expect(w.plan.companies.find((c) => c.aliases.includes("PwC") || c.name === "PwC")!.records).toHaveLength(3);
  await ok(id);
  expect(await listOpenSheets(db)).toEqual([]);
});

it("removes one sheet with its answers and notes, and leaves the rest", async () => {
  await openSheets(db, [sheet("a", "PwC,pwc.in,,,,,", "PricewaterhouseCoopers,pwc.in,,,,,"), sheet("b", H, "Neblio,coindcx.com,,bad-email,,,", "Coin DCX,coindcx.com,,,,,")]);
  for (const r of (await loadWorkspace(db, true)).plan.reviews) await decide(db, { ...r, verdict: "same" }, "Tester");
  expect(await loadWorkspace(db, true)).toMatchObject({ skipped: 1, decisions: [{}, {}] });
  await removeSheet(db, "b");
  const w = await loadWorkspace(db, true);
  expect(await names()).toEqual(["a"]);
  expect(w.decisions).toHaveLength(1);
  expect(w).toMatchObject({ skipped: 0, issues: [] });
  await removeSheet(db, "a");
  await expect(removeSheet(db, "a")).rejects.toThrow(/no open/);
});

it("refuses an exact copy, and numbers a different sheet with the same name", async () => {
  await openSheets(db, [sheet("a", "Acme,acme.com,,,,,")]);
  await expect(openSheets(db, [sheet("renamed", "Acme,acme.com,,,,,")])).rejects.toThrow(/same rows as “a”/);
  await openSheets(db, [sheet("a", "Zeta,zeta.com,,,,,")]);
  expect(await names()).toEqual(["a", "a (2)"]);
});

it("refuses to save if a sheet was added after the page was shown", async () => {
  const id = await openSheets(db, [sheet("a", "Acme,acme.com,,,,,")]);
  const version = await draftVersion(db);
  await openSheets(db, [sheet("b", "Zeta,zeta.com,,,,,")]);
  await expect(approve(db, "Tester", { id, version, openQuestions: 0, decisions: 0 })).rejects.toThrow(/added or removed/);
});

it.runIf(url)("keeps workspaces apart on a hosted Postgres, and makes changes one at a time", async () => {
  const other = await openWorkspace(url!, randomUUID());
  await openSheets(db, [sheet("a", "Acme,acme.com,,,,,")]);
  expect(await listOpenSheets(other)).toEqual([]);
  await Promise.all([openSheets(other, [sheet("x", "Zeta,zeta.com,,,,,")]), openSheets(other, [sheet("y", "Yara,yara.com,,,,,")])]);
  expect((await listOpenSheets(other)).map((s) => s.name).sort()).toEqual(["x", "y"]);
  expect(await names()).toEqual(["a"]);
  await expect(openWorkspace(url!, "x; drop schema public")).rejects.toThrow(/Unknown/);
});
