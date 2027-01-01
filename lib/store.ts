import { randomUUID } from "node:crypto";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { buildPlan, type Decision, type Kind, type Plan } from "./match.ts";
import { parseSheet, type Issue, type Mapping, type SourceRecord } from "./sheet.ts";

type Db = PGlite | Transaction;
export interface Upload { name: string; csv: string; mapping?: Mapping }
export interface Workspace { records: SourceRecord[]; decisions: Decision[]; plan: Plan; issues: Issue[]; skipped: number }
export interface OpenSheet { name: string; rows: number }
export interface ImportRow { id: string; status: string; approved_by: string | null; approved_at: Date | null; created_at: Date; rows: number }
export interface CompanyRow { id: string; name: string; domain: string | null; owner: string; opted_out: boolean; aliases: string[]; sources: number }
export interface ContactRow { id: string; name: string; email: string | null; role: string; owner: string; consent: string; opted_out: boolean; on_hold: boolean; company_id: string | null; company: string | null; can_email: boolean }

export const MAX_ROWS = 2000;
const newId = (prefix: string) => `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 12)}`;

export async function draftId(db: Db): Promise<string | null> {
  return (await db.query<{ id: string }>("select id from imports where status = 'draft'")).rows[0]?.id ?? null;
}

/** Identifies exactly what is open, so a save can be refused if a sheet was added or removed since the page loaded. */
export async function draftVersion(db: Db): Promise<string> {
  return (await db.query<{ v: string }>("select coalesce(md5(string_agg(record_id || record::text, '|' order by position)), '') v from source_rows where import_id = (select id from imports where status = 'draft')")).rows[0]!.v;
}
export async function listOpenSheets(db: Db): Promise<OpenSheet[]> {
  return (await db.query<OpenSheet>("select record->>'sheet' name, count(*)::int \"rows\" from source_rows where import_id = (select id from imports where status = 'draft') group by 1 order by min(position)")).rows;
}
const contents = (records: SourceRecord[]) => JSON.stringify(records.map((r) => Object.entries(r.raw).sort(([a], [b]) => (a < b ? -1 : 1))));

/** Adds sheets to the open import, or starts one. Answers already given are kept. */
export async function openSheets(db: PGlite, uploads: Upload[]): Promise<string> {
  if (!uploads.length) throw new Error("Choose at least one sheet");
  return db.transaction(async (tx) => {
    const open = await draftId(tx);
    const id = open ?? newId("im");
    const here = (await tx.query<{ record: SourceRecord }>("select record from source_rows where import_id = $1 order by position", [id])).rows.map((r) => r.record);
    const taken = new Map<string, string>(); // sheet name -> its contents
    for (const name of new Set(here.map((r) => r.sheet))) taken.set(name, contents(here.filter((r) => r.sheet === name)));

    const sheets = uploads.map((u) => {
      const same = contents(parseSheet(u.name, u.csv, u.mapping).records);
      const copy = [...taken].find(([, c]) => c === same);
      if (copy && same !== "[]") throw new Error(`“${u.name}” has the same rows as “${copy[0]}”, which is already in your list. Nothing was added, so choose your files again without it`);
      let name = u.name;
      for (let n = 2; taken.has(name); n++) name = `${u.name} (${n})`;
      taken.set(name, same);
      return parseSheet(name, u.csv, u.mapping);
    });
    const full = (r: string) => `${id}/${r}`; // the same sheet name can be used again in a later import
    const records = sheets.flatMap((s) => s.records).map((r) => ({ ...r, id: full(r.id) }));
    const issues = sheets.flatMap((s) => s.issues).map((i) => ({ ...i, recordId: full(i.recordId) }));
    if (!records.length) throw new Error("No usable rows found in these sheets");
    const used = (await tx.query<{ n: number }>("select count(*)::int n from source_rows s join imports i on i.id = s.import_id where i.status in ('approved', 'draft')")).rows[0]!.n;
    if (used + records.length > MAX_ROWS) throw new Error(`This version handles up to ${MAX_ROWS} rows in total`);

    if (!open) await tx.query("insert into imports (id) values ($1)", [id]);
    await tx.query("update imports set issues = issues || $2::jsonb, skipped = skipped + $3 where id = $1", [id, JSON.stringify(issues), sheets.reduce((n, s) => n + s.skipped, 0)]);
    await tx.query(
      `insert into source_rows (record_id, import_id, position, record)
       select r->>'id', $1, n + (select coalesce(max(position), 0) from source_rows where import_id = $1), r from jsonb_array_elements($2::jsonb) with ordinality as x(r, n)`,
      [id, JSON.stringify(records)],
    );
    return id;
  });
}

/** Takes one sheet out of the open import, with the answers about its rows. Other sheets stay. */
export async function removeSheet(db: PGlite, name: string): Promise<void> {
  await db.transaction(async (tx) => {
    const id = await draftId(tx);
    if (!id) throw new Error("There are no open sheets");
    const rows = "select record_id from source_rows where import_id = $1 and record->>'sheet' = $2";
    await tx.query(`delete from match_decisions where record_a in (${rows}) or record_b in (${rows})`, [id, name]);
    await tx.query("delete from source_rows where import_id = $1 and record->>'sheet' = $2", [id, name]);
    const { issues, skipped } = (await tx.query<{ issues: Issue[]; skipped: number }>("select issues, skipped from imports where id = $1", [id])).rows[0]!;
    const gone = issues.filter((i) => i.recordId.replace(/:\d+$/, "") === `${id}/${name}`);
    const left = (await tx.query("select 1 from source_rows where import_id = $1 limit 1", [id])).rows.length;
    await tx.query("update imports set issues = $2, skipped = $3, status = $4 where id = $1", [
      id, JSON.stringify(issues.filter((i) => !gone.includes(i))),
      Math.max(0, skipped - gone.filter((i) => i.message.startsWith("Skipped:")).length), left ? "draft" : "discarded",
    ]);
  });
}

/** Everything is matched together: rows already approved plus, if asked, the open import. */
export async function loadWorkspace(db: Db, includeDraft: boolean): Promise<Workspace> {
  const statuses = includeDraft ? ["approved", "draft"] : ["approved"];
  const rows = await db.query<{ record: SourceRecord }>("select s.record from source_rows s join imports i on i.id = s.import_id where i.status = any($1) order by i.seq, s.position", [statuses]);
  const made = await db.query<Decision>("select kind, record_a a, record_b b, verdict from match_decisions d join imports i on i.id = d.import_id where i.status = any($1) order by decided_at", [statuses]);
  const notes = await db.query<{ issues: Issue[]; skipped: number }>("select issues, skipped from imports where status = any($1) order by seq", [statuses]);
  const records = rows.rows.map((r) => r.record);
  const plan = buildPlan(records, made.rows);
  return { records, decisions: made.rows, plan, issues: [...notes.rows.flatMap((n) => n.issues), ...plan.issues], skipped: notes.rows.reduce((n, r) => n + r.skipped, 0) };
}

export async function decide(db: PGlite, d: Decision, by: string): Promise<void> {
  const id = await draftId(db);
  if (!id) throw new Error("There is no open import");
  // Store each pair one way round, so a second answer replaces the first.
  const [a, b] = [d.a, d.b].sort();
  await db.query(
    `insert into match_decisions (import_id, kind, record_a, record_b, verdict, decided_by) values ($1, $2, $3, $4, $5, $6)
     on conflict (kind, record_a, record_b) do update set import_id = $1, verdict = $5, decided_by = $6, decided_at = now()`,
    [id, d.kind, a, b, d.verdict, by],
  );
}
export async function clearDecision(db: PGlite, kind: Kind, a: string, b: string): Promise<void> {
  const [x, y] = [a, b].sort();
  await db.query("delete from match_decisions where kind = $1 and record_a = $2 and record_b = $3 and import_id = $4", [kind, x, y, await draftId(db)]);
}

/** Chooses the lasting ID for each group, reusing the IDs its rows already have. */
function assignIds(groups: string[][], home: Map<string, string | null>, prefix: string) {
  const kept = new Set<string>();
  const ids = groups.map((g) => {
    const old = g.map((r) => home.get(r)).find((id) => id && !kept.has(id));
    const id = old ?? newId(prefix);
    kept.add(id);
    return { id, fresh: !old };
  });
  const absorbed = new Map<string, string>();
  groups.forEach((g, i) => g.forEach((r) => {
    const h = home.get(r);
    if (h && !kept.has(h) && !absorbed.has(h)) absorbed.set(h, ids[i]!.id);
  }));
  return { ids, absorbed };
}

/** Rewrites the clean records from the approved rows. Runs only inside approve and undo. */
async function rebuild(tx: Transaction): Promise<void> {
  const { plan } = await loadWorkspace(tx, false);
  const homes = (await tx.query<{ record_id: string; home_company_id: string | null; home_contact_id: string | null }>("select record_id, home_company_id, home_contact_id from source_rows")).rows;
  await tx.exec("update companies set active = false, merged_into = null; update contacts set active = false, merged_into = null; update source_rows set company_id = null, contact_id = null; delete from company_aliases;");

  const co = assignIds(plan.companies.map((c) => c.records), new Map(homes.map((h) => [h.record_id, h.home_company_id])), "co");
  for (const [i, c] of plan.companies.entries()) {
    const { id, fresh } = co.ids[i]!;
    await tx.query(
      `insert into companies (id, name, domain, owner, opted_out) values ($1, $2, $3, $4, $5)
       on conflict (id) do update set name = $2, domain = $3, owner = $4, opted_out = $5, active = true`,
      [id, c.name, c.domain, c.owner, c.optedOut],
    );
    for (const alias of c.aliases) await tx.query("insert into company_aliases values ($1, $2)", [id, alias]);
    await tx.query("update source_rows set company_id = $1, home_company_id = case when $2 then $1 else coalesce(home_company_id, $1) end where record_id = any($3)", [id, fresh, c.records]);
  }
  for (const [from, to] of co.absorbed) await tx.query("update companies set merged_into = $2 where id = $1", [from, to]);

  const held = new Set(plan.reviews.filter((r) => r.kind === "contact" && r.optOutAtRisk).flatMap((r) => [...r.groupA, ...r.groupB]));
  const ct = assignIds(plan.contacts.map((c) => c.records), new Map(homes.map((h) => [h.record_id, h.home_contact_id])), "ct");
  for (const [i, c] of plan.contacts.entries()) {
    const { id, fresh } = ct.ids[i]!;
    await tx.query(
      `insert into contacts (id, company_id, name, email, role, owner, consent, opted_out, on_hold) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (id) do update set company_id = $2, name = $3, email = $4, role = $5, owner = $6, consent = $7, opted_out = $8, on_hold = $9, active = true`,
      [id, c.company === null ? null : co.ids[c.company]!.id, c.name, c.email, c.role, c.owner, c.consent, c.optedOut, !c.optedOut && c.records.some((r) => held.has(r))],
    );
    await tx.query("update source_rows set contact_id = $1, home_contact_id = case when $2 then $1 else coalesce(home_contact_id, $1) end where record_id = any($3)", [id, fresh, c.records]);
  }
  for (const [from, to] of ct.absorbed) await tx.query("update contacts set merged_into = $2 where id = $1", [from, to]);
}

/** The only way clean records get written: a named person approving what they were shown. */
export async function approve(db: PGlite, by: string, seen: { id: string; version: string; openQuestions: number; decisions: number }): Promise<void> {
  if (!by.trim()) throw new Error("Enter your name to approve");
  await db.transaction(async (tx) => {
    if ((await draftId(tx)) !== seen.id) throw new Error("This import is no longer open");
    if ((await draftVersion(tx)) !== seen.version) throw new Error("Sheets were added or removed since this page was loaded. Check it again before saving");
    const now = await loadWorkspace(tx, true);
    if (now.plan.reviews.length !== seen.openQuestions || now.decisions.length !== seen.decisions) throw new Error("Answers changed since this page was loaded. Check it again before approving");
    await tx.query("update imports set status = 'approved', approved_by = $2, approved_at = now() where id = $1", [seen.id, by.trim()]);
    await rebuild(tx);
  });
}

/** Reopens the latest approved import. Records go back to how they were before it. */
export async function undoLatest(db: PGlite): Promise<void> {
  await db.transaction(async (tx) => {
    if (await draftId(tx)) throw new Error("Finish or discard the open import first");
    const last = (await tx.query<{ id: string }>("select id from imports where status = 'approved' order by seq desc limit 1")).rows[0];
    if (!last) throw new Error("There is nothing to undo");
    await tx.query("update imports set status = 'draft', approved_by = null, approved_at = null where id = $1", [last.id]);
    await rebuild(tx);
  });
}
export async function discardDraft(db: PGlite): Promise<void> {
  await db.query("update imports set status = 'discarded' where status = 'draft'");
}

export async function listImports(db: Db): Promise<ImportRow[]> {
  return (await db.query<ImportRow>("select i.id, status, approved_by, approved_at, created_at, (select count(*)::int from source_rows s where s.import_id = i.id) \"rows\" from imports i order by seq desc")).rows;
}
export async function listCompanies(db: Db): Promise<CompanyRow[]> {
  return (await db.query<CompanyRow>(
    `select id, name, domain, coalesce(owner, '') owner, opted_out,
       coalesce((select array_agg(alias order by alias) from company_aliases a where a.company_id = c.id), '{}') aliases,
       (select count(*)::int from source_rows s where s.company_id = c.id) sources
     from companies c where active order by lower(name), id`)).rows;
}
export async function listContacts(db: Db): Promise<ContactRow[]> {
  return (await db.query<ContactRow>(
    `select p.id, p.name, p.email, coalesce(p.role, '') "role", coalesce(p.owner, '') owner, p.consent, p.opted_out, p.on_hold, p.company_id, c.name company,
       (p.email is not null and p.consent = 'yes' and not p.opted_out and not p.on_hold and not coalesce(c.opted_out, false)) can_email
     from contacts p left join companies c on c.id = p.company_id where p.active order by lower(p.name), p.id`)).rows;
}
