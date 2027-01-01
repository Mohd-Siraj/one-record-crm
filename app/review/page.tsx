import Link from "next/link";
import type { ReactNode } from "react";
import { getDb } from "../../lib/db.ts";
import { explain } from "../../lib/explain.ts";
import { rowLabel } from "../../lib/export.ts";
import type { Kind, Review } from "../../lib/match.ts";
import type { SourceRecord } from "../../lib/sheet.ts";
import { draftId, draftVersion, listOpenSheets, loadWorkspace } from "../../lib/store.ts";
import { answer, approveImport, clearAnswer, discard } from "../actions.ts";

export const dynamic = "force-dynamic";
const Pair = ({ kind, a, b, at }: { kind: Kind; a: string; b: string; at?: number }) => (
  <><input type="hidden" name="kind" value={kind} /><input type="hidden" name="a" value={a} /><input type="hidden" name="b" value={b} />{at !== undefined && <input type="hidden" name="at" value={at} />}</>
);
type Column = [name: string, pick: (r: SourceRecord) => string | null];
const COMPANY: Column[] = [["Name", (r) => r.company], ["Web address", (r) => r.domain], ["People", (r) => r.contact], ["Found in", (r) => rowLabel(r.id)]];
const PERSON: Column[] = [["Name", (r) => r.contact], ["Company", (r) => r.company], ["Email", (r) => r.email], ["Job title", (r) => r.role], ["Found in", (r) => rowLabel(r.id)]];

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ error?: string; at?: string }> }) {
  const query = await searchParams;
  const error = query.error && <p className="error" role="alert">{query.error}</p>;
  const db = await getDb();
  const id = await draftId(db);
  if (!id) return <><h1>No questions right now</h1>{error}<p>When you add sheets, this page asks about entries that might be duplicates.</p><Link className="button" href="/">Add sheets</Link></>;

  const version = await draftVersion(db); // read first, so a change while loading makes the save stop
  const sheets = await listOpenSheets(db);
  const { records, decisions, plan, issues, skipped } = await loadWorkspace(db, true);
  const by = new Map(records.map((r) => [r.id, r]));
  const list = (ids: string[], f: Column[1]) => [...new Set(ids.map((x) => f(by.get(x)!)).filter((v): v is string => Boolean(v)))];
  const label = (kind: Kind, x: string) => (kind === "company" ? by.get(x)!.company : `${by.get(x)!.contact} (${by.get(x)!.company || "no company"})`);
  const ready = plan.reviews.filter((r) => !r.waitsOnCompany);
  const later = plan.reviews.length - ready.length;
  const automatic = plan.merges.filter((m) => m.reason !== "Confirmed by a person");
  const mine = decisions.filter((d) => d.a.startsWith(id) || d.b.startsWith(id));
  const last = mine.at(-1);
  const at = Math.min(Math.max(0, Number.parseInt(query.at ?? "0", 10) || 0), Math.max(0, ready.length - 1));
  const current = ready[at];
  const noun = (k: Kind) => (k === "company" ? "company" : "person");

  const question = (r: Review) => {
    const { why, tip } = explain(r);
    const title = (x: string) => (r.kind === "company" ? by.get(x)!.company : by.get(x)!.contact);
    const same = title(r.a) === title(r.b);
    return (
      <article className="question">
        <p className="muted">Question {at + 1} of {ready.length}</p>
        <h2>{same ? <>Are these two “{title(r.a)}” entries the same {noun(r.kind)}?</> : <>Are “{title(r.a)}” and “{title(r.b)}” the same {noun(r.kind)}?</>}</h2>
        <p><strong>Why we’re asking:</strong> {why}<br /><span className="muted">{tip}</span></p>
        {r.optOutAtRisk && <p className="notice">One of these asked not to be contacted. Until you answer, neither is marked as OK to email.</p>}
        <table className="compare">
          <thead><tr><th><span className="sr">Detail</span></th><th>Entry 1</th><th>Entry 2</th></tr></thead>
          <tbody>{(r.kind === "company" ? COMPANY : PERSON).map(([name, f]) => {
            const a = list(r.groupA, f), b = list(r.groupB, f), match = name !== "Found in" && a.some((v) => b.includes(v));
            const cell = (v: string[]): ReactNode => (v.length ? v.join(", ") : <span className="muted">Not given</span>);
            return <tr key={name} className={match ? "match" : undefined}><th scope="row">{name}{match && <small>Matches</small>}</th><td>{cell(a)}</td><td>{cell(b)}</td></tr>;
          })}</tbody>
        </table>
        <form action={answer}><Pair kind={r.kind} a={r.a} b={r.b} at={at} />
          <button name="verdict" value="same">Yes, combine them</button>
          <button name="verdict" value="different" className="quiet">No, keep both</button>
          {ready.length > 1 && <Link href={`/review?at=${(at + 1) % ready.length}`}>Not sure, skip</Link>}
        </form>
      </article>
    );
  };
  return (
    <>
      <h1>{current ? "Help us with the ones we’re not sure about" : "All questions answered"}</h1>
      {error}
      <p className="muted">{sheets.length === 1 ? "Sheet" : "Sheets"}: {sheets.map((s) => s.name).join(", ")}. <Link href="/">Add or remove sheets</Link></p>
      <ul className="numbers">
        <li><b>{records.length}</b> rows read</li>
        <li><b>{automatic.length}</b> clear duplicates combined for you</li>
        <li><b>{plan.companies.length}</b> companies and <b>{plan.contacts.length}</b> people so far</li>
      </ul>
      {last && (
        <form action={clearAnswer} className="last" role="status"><Pair kind={last.kind} a={last.a} b={last.b} />
          <span>{last.verdict === "same" ? "Combined" : "Kept separate"}: {label(last.kind, last.a)} and {label(last.kind, last.b)}</span><button className="quiet">Undo</button>
        </form>
      )}
      {current ? question(current) : <p>Check your name below and save to get your clean list.</p>}
      {later > 0 && <p className="muted">{later} more about people may follow. They depend on your answers about companies.</p>}

      <section className="panel">
        <h2>{plan.reviews.length ? "Finished, or want to stop here?" : "Save your clean list"}</h2>
        <p>{plan.reviews.length ? `You can save now. Anything you haven’t answered stays as separate entries, and anyone who may have asked not to be contacted stays off the email list.` : "This creates one record for each company and person. You can undo it later."}</p>
        <form action={approveImport}>
          <input type="hidden" name="id" value={id} /><input type="hidden" name="version" value={version} /><input type="hidden" name="open" value={plan.reviews.length} /><input type="hidden" name="decisions" value={decisions.length} />
          <div><label className="label" htmlFor="by">Your name, so the team knows who checked</label>
            <input id="by" name="by" required maxLength={80} autoComplete="name" placeholder="e.g. Priya Sharma" /></div>
          <button className={current && "quiet"}>Save clean list</button>
        </form>
      </section>

      <h2>Check the details</h2>
      {ready.length > 1 && <details><summary>See all {ready.length} questions</summary><ol>{ready.map((r, i) => <li key={r.kind + r.a + r.b}><Link href={`/review?at=${i}`}>{label(r.kind, r.a)} and {label(r.kind, r.b)}</Link></li>)}</ol></details>}
      <details><summary>{automatic.length} duplicates combined for you</summary><p className="muted">If one of these is wrong, split it.</p><ul className="rows">{automatic.map((m) => (
        <li key={m.kind + m.a + m.b}><span>{label(m.kind, m.a)} <span className="muted">({rowLabel(m.a)})</span> and {label(m.kind, m.b)} <span className="muted">({rowLabel(m.b)})</span><br /><small className="muted">{m.reason}</small></span>
          <form action={answer}><Pair kind={m.kind} a={m.a} b={m.b} /><button name="verdict" value="different" className="quiet">Split</button></form></li>
      ))}</ul></details>
      {/* Answers from saved imports change only by undoing that import. */}
      {mine.length > 0 && <details><summary>{mine.length} {mine.length === 1 ? "answer" : "answers"} you gave</summary><ul className="rows">{mine.map((d) => (
        <li key={d.kind + d.a + d.b}><span>{label(d.kind, d.a)} and {label(d.kind, d.b)}: <strong>{d.verdict === "same" ? "combined" : "kept separate"}</strong></span>
          <form action={clearAnswer}><Pair kind={d.kind} a={d.a} b={d.b} /><button className="quiet">Take back</button></form></li>
      ))}</ul></details>}
      <details><summary>{issues.length} things to fix in your sheets</summary><p className="muted">We kept going, but you may want to correct these. {skipped > 0 && `Rows skipped: ${skipped}.`}</p><ul>{issues.map((i, k) => <li key={k}>{rowLabel(i.recordId)}: {i.message}</li>)}</ul></details>
      <details><summary>Start over</summary><p className="muted">Removes all open sheets and your answers. Lists you saved earlier stay as they are.</p><form action={discard}><button className="quiet">Discard all open sheets</button></form></details>
    </>
  );
}
