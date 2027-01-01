import { companyKey, companyTokens, isRoleInbox, personKey, personTokens, almostSame, type Consent } from "./normalize.ts";
import type { Issue, SourceRecord } from "./sheet.ts";

export type Kind = "company" | "contact";
export interface Decision { kind: Kind; a: string; b: string; verdict: "same" | "different" }
export interface Merge { kind: Kind; a: string; b: string; reason: string }
export interface Review extends Merge {
  groupA: string[];
  groupB: string[];
  /** Answering the company question first may settle this one. */
  waitsOnCompany: boolean;
  /** One side opted out, so the other must not be contacted until this is answered. */
  optOutAtRisk: boolean;
}
export interface CompanyDraft { records: string[]; name: string; domain: string | null; aliases: string[]; owner: string; optedOut: boolean }
export interface ContactDraft { records: string[]; company: number | null; name: string; email: string | null; role: string; owner: string; consent: Consent; optedOut: boolean }
export interface Plan { companies: CompanyDraft[]; contacts: ContactDraft[]; merges: Merge[]; reviews: Review[]; issues: Issue[] }

/** Union-find that refuses to join anything a person has marked as different. */
class Groups {
  private parent = new Map<string, string>();
  private different: [string, string][];
  constructor(ids: string[], different: [string, string][]) {
    for (const id of ids) this.parent.set(id, id);
    this.different = different.filter(([a, b]) => this.parent.has(a) && this.parent.has(b));
  }
  find(id: string): string {
    let p = id;
    while (this.parent.get(p) !== p) p = this.parent.get(p)!;
    return p;
  }
  blocked(a: string, b: string): boolean {
    if (!this.different.length) return false;
    const x = this.find(a), y = this.find(b);
    return this.different.some(([p, q]) => {
      const m = this.find(p), n = this.find(q);
      return (m === x && n === y) || (m === y && n === x);
    });
  }
  join(a: string, b: string): boolean {
    const x = this.find(a), y = this.find(b);
    if (x === y || this.blocked(a, b)) return false;
    this.parent.set(y, x);
    return true;
  }
  all(): string[][] {
    const out = new Map<string, string[]>();
    for (const id of this.parent.keys()) {
      const root = this.find(id);
      out.set(root, [...(out.get(root) ?? []), id]);
    }
    return [...out.values()];
  }
}

const pairs = <T>(xs: T[]): [T, T][] => xs.flatMap((x, i) => xs.slice(i + 1).map((y): [T, T] => [x, y]));
function groupBy<T>(xs: T[], key: (x: T) => string | null): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    if (k) { const g = out.get(k); if (g) g.push(x); else out.set(k, [x]); }
  }
  return out;
}

/** Why two company names might be the same company, or null. */
export function companyNameHint(a: string, b: string): string | null {
  const ka = companyKey(a), kb = companyKey(b);
  if (!ka || !kb) return null;
  if (ka === kb) return "Same name after cleaning";
  const ta = companyTokens(a), tb = companyTokens(b);
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (short.length < long.length) {
    if (short.join("").length >= 3 && short.every((t) => long.includes(t))) return "One name contains the other";
    const significant = long.filter((t) => !["of", "and", "the", "for"].includes(t));
    if (short.length === 1 && short[0]!.length >= 3 && significant.map((t) => t[0]).join("") === short[0]) return "One name looks like the initials of the other";
  }
  if (Math.min(ka.length, kb.length) >= 5 && almostSame(ka, kb)) return "Names are spelled almost the same";
  return null;
}

function isInitialMatch(a: string, b: string): boolean {
  const x = personTokens(a), y = personTokens(b);
  if (x.length < 2 || y.length < 2 || x.at(-1) !== y.at(-1)) return false;
  const f = x[0]!, g = y[0]!;
  return f !== g && (f.length === 1 || g.length === 1) && f[0] === g[0];
}

const mostCommon = (xs: string[]) => {
  const counts = groupBy(xs, (x) => x);
  return [...counts.entries()].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? "";
};

/**
 * Pure function: same rows and same human decisions always give the same plan.
 * It only proposes. Nothing here writes to the database.
 */
export function buildPlan(records: SourceRecord[], decisions: Decision[] = []): Plan {
  const byId = new Map(records.map((r) => [r.id, r]));
  const get = (id: string) => byId.get(id)!;
  const merges: Merge[] = [];
  const reviews: Review[] = [];
  const issues: Issue[] = [];

  const start = (kind: Kind, ids: string[]) => {
    const mine = decisions.filter((d) => d.kind === kind && ids.includes(d.a) && ids.includes(d.b));
    const groups = new Groups(ids, mine.filter((d) => d.verdict === "different").map((d) => [d.a, d.b]));
    const join = (a: string, b: string, reason: string) => {
      if (groups.join(a, b)) merges.push({ kind, a, b, reason });
    };
    for (const d of mine) if (d.verdict === "same") {
      join(d.a, d.b, "Confirmed by a person");
      if (groups.find(d.a) !== groups.find(d.b)) issues.push({ recordId: d.a, message: `Two answers contradict each other, so this ${kind} was kept separate` });
    }
    return { groups, join };
  };

  // ---- Companies ----
  const withCompany = records.filter((r) => r.company);
  const co = start("company", withCompany.map((r) => r.id));

  for (const [domain, rs] of groupBy(withCompany, (r) => r.domain))
    for (const [a, b] of pairs(rs))
      if (companyNameHint(a.company, b.company)) co.join(a.id, b.id, `Same domain (${domain}) and matching names`);

  // A shared name is only enough when at most one group with that name has a domain.
  // Otherwise a row without a domain would silently glue two different companies together.
  for (const rs of groupBy(withCompany, (r) => companyKey(r.company)).values()) {
    const domainOwners = new Set<string>();
    for (const r of rs) {
      const root = co.groups.find(r.id);
      if (withCompany.some((x) => x.domain && co.groups.find(x.id) === root)) domainOwners.add(root);
    }
    // A similar name on another domain ("Polygon Labs" next to "Polygon") is a rival owner too,
    // so a row that has only a name must go to a person instead of being guessed.
    const roots = new Set(rs.map((r) => co.groups.find(r.id)));
    const rival = domainOwners.size === 1 && withCompany.some((x) => x.domain && !roots.has(co.groups.find(x.id)) && companyNameHint(x.company, rs[0]!.company)?.startsWith("One name"));
    if (domainOwners.size > 1 || rival) continue;
    for (const r of rs.slice(1)) co.join(rs[0]!.id, r.id, "Same name after cleaning");
  }

  const companyGroups = co.groups.all();
  const companySides = companyGroups.map((ids) => {
    const rs = ids.map(get);
    return { ids, rs, domains: new Set(rs.flatMap((r) => r.domain ?? [])) };
  });
  for (const [{ ids: ga, rs: A, domains: da }, { ids: gb, rs: B, domains: db }] of pairs(companySides)) {
    const shared = [...da].find((d) => db.has(d));
    const conflict = da.size > 0 && db.size > 0 && !shared;
    let best: { a: string; b: string; reason: string } | null = null;
    for (const a of A) for (const b of B) {
      const hint = companyNameHint(a.company, b.company);
      // Different domains plus a merely similar spelling is usually two real companies.
      if (!hint || (conflict && hint.startsWith("Names are spelled"))) continue;
      if (!best || hint.startsWith("Same name")) best = { a: a.id, b: b.id, reason: hint + (conflict ? `, but different domains (${[...da][0]} and ${[...db][0]})` : "") };
    }
    if (!best && shared) best = { a: A.find((r) => r.domain === shared)!.id, b: B.find((r) => r.domain === shared)!.id, reason: `Same domain (${shared}), but the names do not match` };
    if (best && !co.groups.blocked(best.a, best.b)) reviews.push({ kind: "company", ...best, groupA: ga, groupB: gb, waitsOnCompany: false, optOutAtRisk: false });
  }

  const companyIndex = new Map(companyGroups.flatMap((g, i) => g.map((id): [string, number] => [id, i])));
  const pendingCompanies = new Set(reviews.map((r) => [companyIndex.get(r.a)!, companyIndex.get(r.b)!].sort((x, y) => x - y).join("-")));

  // ---- Contacts ----
  const people = records.filter((r) => r.contact);
  const ct = start("contact", people.map((r) => r.id));
  const companyOf = (r: SourceRecord) => companyIndex.get(r.id) ?? null;
  const sameName = (a: SourceRecord, b: SourceRecord) => personKey(a.contact) === personKey(b.contact);

  for (const rs of groupBy(people, (r) => (r.email && !isRoleInbox(r.email) ? r.email : null)).values())
    for (const [a, b] of pairs(rs)) if (sameName(a, b) || isInitialMatch(a.contact, b.contact)) ct.join(a.id, b.id, "Same email address and matching name");

  // Same name at the same company is enough, unless the emails disagree.
  for (const rs of groupBy(people, (r) => (companyOf(r) === null ? null : `${companyOf(r)}|${personKey(r.contact)}`)).values()) {
    const roots = new Set(rs.map((r) => ct.groups.find(r.id)));
    const emails = new Set(people.filter((r) => r.email && roots.has(ct.groups.find(r.id))).map((r) => r.email));
    if (emails.size > 1) continue;
    for (const r of rs.slice(1)) ct.join(rs[0]!.id, r.id, "Same name at the same company");
  }

  for (const [{ ids: ga, rs: A }, { ids: gb, rs: B }] of pairs(ct.groups.all().map((ids) => ({ ids, rs: ids.map(get) })))) {
    let found: { a: SourceRecord; b: SourceRecord; reason: string } | null = null;
    for (const a of A) for (const b of B) {
      if (found) break;
      const sameCompany = companyOf(a) !== null && companyOf(a) === companyOf(b);
      const sameEmail = a.email !== null && a.email === b.email;
      if (sameName(a, b)) {
        found = { a, b, reason: sameCompany ? "Same name and company, but different emails" : companyOf(a) === null || companyOf(b) === null ? "Same name, but one row has no company" : "Same name at different companies" };
      } else if (sameEmail && !isRoleInbox(a.email!)) found = { a, b, reason: "Same email address, but different names" };
      else if (sameCompany && isInitialMatch(a.contact, b.contact)) found = { a, b, reason: "Same surname and first initial at the same company" };
    }
    if (!found || ct.groups.blocked(ga[0]!, gb[0]!)) continue;
    const key = [companyOf(found.a) ?? -1, companyOf(found.b) ?? -1].sort((x, y) => x - y).join("-");
    const out = (g: string[]) => g.some((id) => get(id).optOut);
    reviews.push({ kind: "contact", a: found.a.id, b: found.b.id, reason: found.reason, groupA: ga, groupB: gb, waitsOnCompany: pendingCompanies.has(key), optOutAtRisk: out(ga) !== out(gb) });
  }

  // ---- Draft clean records ----
  const pickOwner = (rs: SourceRecord[], label: string) => {
    const owners = [...new Set(rs.map((r) => r.owner).filter(Boolean))];
    if (owners.length > 1) issues.push({ recordId: rs[0]!.id, message: `${label} has more than one owner (${owners.join(", ")}): using ${owners[0]}` });
    return owners[0] ?? "";
  };
  const companies = companyGroups.map((g): CompanyDraft => {
    const rs = g.map(get);
    const name = mostCommon(rs.map((r) => r.company));
    return {
      records: g, name, domain: mostCommon(rs.flatMap((r) => r.domain ?? [])) || null,
      aliases: [...new Set(rs.map((r) => r.company))].filter((n) => n !== name),
      owner: pickOwner(rs, name),
      // An opt-out on a row that names a person belongs to that person, not to the whole company.
      optedOut: rs.some((r) => r.optOut && !r.contact),
    };
  });
  const contacts = ct.groups.all().map((g): ContactDraft => {
    const rs = g.map(get);
    const optedOut = rs.some((r) => r.optOut);
    const said = new Set(rs.map((r) => r.consent));
    const linked = [...new Set(rs.flatMap((r) => companyOf(r) ?? []))];
    const name = mostCommon(rs.map((r) => r.contact));
    if (linked.length > 1) issues.push({ recordId: g[0]!, message: `${name} is linked to more than one company: using ${companies[linked[0]!]!.name}` });
    return {
      records: g, company: linked[0] ?? null, name,
      email: rs.find((r) => r.email)?.email ?? null, role: rs.find((r) => r.role)?.role ?? "",
      owner: pickOwner(rs, name),
      consent: optedOut || said.has("no") ? "no" : said.has("yes") ? "yes" : "unknown",
      optedOut,
    };
  });
  return { companies, contacts, merges, reviews, issues };
}
