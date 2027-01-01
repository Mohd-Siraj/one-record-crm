import Link from "next/link";
import { getDb } from "../../lib/db.ts";
import { listCompanies, listContacts, type ContactRow } from "../../lib/store.ts";
import { Tip } from "../tip.tsx";

export const dynamic = "force-dynamic";
function emailStatus(c: ContactRow): string {
  if (c.can_email) return "Yes";
  if (c.opted_out) return "No, asked not to be contacted";
  if (c.on_hold) return "On hold, a possible duplicate asked not to be contacted";
  if (!c.email) return "No email address";
  if (c.consent === "yes") return "No, the company asked not to be contacted";
  return c.consent === "no" ? "No, did not agree to emails" : "Don’t know, no answer on emails";
}

export default async function Records({ searchParams }: { searchParams: Promise<{ q?: string; saved?: string }> }) {
  const { q = "", saved } = await searchParams;
  const db = await getDb();
  const companies = await listCompanies(db), contacts = await listContacts(db);
  if (!companies.length && !contacts.length) return <><h1>Your clean list is empty</h1><p>Add sheets, answer a few questions and save. Your companies and people will then appear here.</p><Link className="button" href="/">Add sheets</Link></>;

  const find = q.trim().toLowerCase();
  const has = (...values: (string | null)[]) => !find || values.some((v) => v?.toLowerCase().includes(find));
  const cs = companies.filter((c) => has(c.name, c.domain, c.owner, c.id, ...c.aliases));
  const ps = contacts.filter((c) => has(c.name, c.company, c.email, c.owner, c.id));
  return (
    <>
      <h1>Your clean list</h1>
      {saved && <p className="done" role="status">Saved. Each company and person now has one record. To change something, go to Add sheets and choose Undo and reopen.</p>}
      <p className="lead">{companies.length} companies and {contacts.length} people. {contacts.filter((c) => c.can_email).length} people are OK to email.</p>
      <ul className="downloads">
        <li><a className="button quiet" href="/export/companies.csv">Download companies</a><small>For your CRM or Excel</small></li>
        <li><a className="button quiet" href="/export/contacts.csv">Download people</a><small>Shows who is OK to email</small></li>
        <li><a className="button quiet" href="/export/report.md">Download report</a><small>What was combined, and why</small></li>
      </ul>
      <form className="search" role="search">
        <label htmlFor="q">Search</label>
        <input id="q" name="q" type="search" defaultValue={q} placeholder="Company, person or email" />
        <button className="quiet">Search</button>{find && <Link href="/records">Show all</Link>}
      </form>

      <h2>Companies ({cs.length})</h2>
      {cs.length === 0 ? <p className="muted">No companies match “{q}”.</p> : <div className="scroll"><table>
        <thead><tr><th>Company</th><th>Website</th>
          <th>Looked after by</th>
          <th>Also typed as</th>
          <th>Found in</th>
          <th>ID <Tip about="ID">A permanent code for this company. It stays the same when the name or spelling changes, so other tools can rely on it.</Tip></th></tr></thead>
        <tbody>{cs.map((c) => <tr key={c.id}><td>{c.name}{c.opted_out && <span className="tag">Do not contact</span>}</td><td>{c.domain ?? "–"}</td><td>{c.owner || "–"}</td><td>{c.aliases.join(", ") || "–"}</td><td className="nowrap">{c.sources} {c.sources === 1 ? "row" : "rows"}</td><td><code>{c.id}</code></td></tr>)}</tbody>
      </table></div>}

      <h2>People ({ps.length})</h2>
      {ps.length === 0 ? <p className="muted">No people match “{q}”.</p> : <div className="scroll"><table>
        <thead><tr><th>Person</th><th>Company</th><th>Email</th>
          <th>OK to email? <Tip about="OK to email?">Yes only if they agreed to emails and no sheet says they asked not to be contacted.</Tip></th>
          <th>ID</th></tr></thead>
        <tbody>{ps.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.company ?? "–"}</td><td>{c.email ?? "–"}</td><td className={c.can_email ? "ok" : undefined}>{emailStatus(c)}</td><td><code>{c.id}</code></td></tr>)}</tbody>
      </table></div>}
    </>
  );
}
