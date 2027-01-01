import Link from "next/link";
import { getDb } from "../lib/db.ts";
import { listImports, listOpenSheets } from "../lib/store.ts";
import { importSamples, removeOpenSheet, undo } from "./actions.ts";
import { Upload } from "./upload.tsx";

export const dynamic = "force-dynamic";

function Example() {
  return (
    <section className="example" aria-label="Example">
      <div>
        <h2>Your sheets say</h2>
        <ul>
          <li>Coin Switch <small>sponsor sheet</small></li>
          <li>CoinSwitch <small>speaker sheet</small></li>
          <li>CoinSwitch Pvt. Ltd. <small>ticket sheet</small></li>
        </ul>
      </div>
      <p className="arrow" aria-hidden="true">→</p>
      <div>
        <h2>You get</h2>
        <p className="result">CoinSwitch <small>1 company, 1 permanent ID</small></p>
      </div>
    </section>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const db = await getDb();
  const sheets = await listOpenSheets(db);
  const open = sheets.length > 0;
  const saved = (await listImports(db)).filter((i) => i.status === "approved");
  return (
    <>
      <h1>{open ? "Your sheets" : "Turn messy contact sheets into one clean list"}</h1>
      <p className="lead">{open ? "All of these are compared with each other. Add more at any time, and your answers are kept." : "The same company is often typed differently in every sheet. This tool finds the duplicates, asks you when it isn’t sure, and keeps one record for each company and person."}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {open ? (
        <section>
          <ul className="sheets">{sheets.map((s) => (
            <li key={s.name}><span>{s.name} <span className="muted">{s.rows} {s.rows === 1 ? "row" : "rows"}</span></span>
              <form action={removeOpenSheet}><input type="hidden" name="name" value={s.name} /><button className="link" aria-label={`Remove ${s.name}`}>Remove</button></form></li>
          ))}</ul>
          <p className="muted">Removing a sheet also removes your answers about it.</p>
          <Link className="button" href="/review">Continue to questions</Link>
        </section>
      ) : <Example />}
      <section className="panel">
        <h2>{open ? "Add another sheet" : "Add your sheets"}</h2>
        {!open && <p>Sponsor, speaker or ticket-buyer lists. From Google Sheets, choose File, Download, Microsoft Excel.</p>}
        <Upload />
      </section>
      {!open && (
        <form action={importSamples} className="sample">
          <p><strong>Just looking?</strong> Try it with sample sponsors, speakers and ticket buyers.</p>
          <button className="quiet">Try with example sheets</button>
        </form>
      )}
      {saved.length > 0 && (
        <>
          <h2>Saved before</h2>
          <ul className="sheets">{saved.map((i, k) => (
            <li key={i.id}><span>{i.created_at.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} <span className="muted">{i.rows} rows, saved by {i.approved_by}</span></span>
              {k === 0 && !open && <form action={undo}><button className="link">Undo and reopen</button></form>}</li>
          ))}</ul>
        </>
      )}
    </>
  );
}
