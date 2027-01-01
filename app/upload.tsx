"use client";
import Papa from "papaparse";
import { useState, useTransition } from "react";
import { tabsToCsv } from "../lib/excel.ts";
import { addSheets, FIELDS, guessMapping, type Field, type Mapping } from "../lib/sheet.ts";
import { importSheets } from "./actions.ts";

const LABELS: Record<Field, string> = {
  company: "Company", website: "Website", contact: "Person", email: "Email", role: "Job title",
  owner: "Looked after by", consent: "Said yes to emails", optOut: "Asked not to be contacted",
};
interface Sheet { name: string; csv: string; headers: string[]; example: string[]; rows: number; mapping: Mapping }

/** True when the headings were recognised well enough to go on without changes. */
const guessed = (s: Sheet) => { const m = guessMapping(s.headers); return Boolean(m.company || m.contact); };

/** One CSV per sheet. An Excel file can hold several, one per tab. */
async function read(f: File): Promise<{ name: string; csv: string }[]> {
  const name = f.name.replace(/\.(csv|xlsx)$/i, "");
  if (/\.csv$/i.test(f.name)) return [{ name, csv: await f.text() }];
  const { default: readExcel } = await import("read-excel-file/browser"); // loaded only when needed
  return tabsToCsv(name, await readExcel(f, { trim: false }));
}

export function Upload() {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  async function choose(files: File[]) {
    const known = files.filter((f) => /\.(csv|xlsx)$/i.test(f.name));
    const others = files.filter((f) => !known.includes(f)).map((f) => f.name);
    const unread: string[] = [], empty: string[] = [];
    const found = (await Promise.all(known.map(async (f) => {
      try {
        const tabs = await read(f);
        if (!tabs.length) empty.push(f.name);
        return tabs;
      } catch (e) {
        console.warn(f.name, e);
        unread.push(f.name);
        return [];
      }
    }))).flat();
    const added = found.map(({ name, csv }): Sheet => {
      const [headers = [], ...rest] = Papa.parse<string[]>(csv.replace(/^\uFEFF/, "")).data;
      const filled = rest.filter((r) => r.some((c) => c.trim()));
      const example = headers.map((_, i) => filled.map((r) => r[i]?.trim()).find(Boolean) ?? "");
      return { name, csv, headers, example, rows: filled.length, mapping: guessMapping(headers) };
    });
    const next = addSheets(sheets, added);
    setSheets(next.sheets);
    setNote([
      others.length ? `Not added, because only Excel (.xlsx) and CSV files work: ${others.join(", ")}.` : "",
      unread.length ? `Could not open: ${unread.join(", ")}. If it has a password, remove it and try again.` : "",
      empty.length ? `Nothing found in: ${empty.join(", ")}.` : "",
      next.copies.length ? `Already in your list, so not added again: ${next.copies.join(", ")}.` : "",
    ].filter(Boolean).join(" "));
  }
  const total = sheets.reduce((n, s) => n + s.rows, 0);
  const set = (i: number, field: Field, value: string) => setSheets((all) => all.map((s, k) => (k === i ? { ...s, mapping: { ...s.mapping, [field]: value || undefined } } : s)));
  const ready = sheets.length > 0 && sheets.every((s) => s.mapping.company || s.mapping.contact);
  return (
    <>
      <label className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!busy) void choose([...e.dataTransfer.files]); }}>
        <input className="sr" type="file" accept=".xlsx,.csv,text/csv" multiple disabled={busy} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void choose(files); }} />
        <span className={sheets.length ? "button quiet" : "button"}>{sheets.length ? "+ Add more sheets" : "Choose files"}</span>
        <span className="muted">{sheets.length ? "The sheets below stay in your list." : "Excel or CSV. Pick one or many, or drop them here."}</span>
      </label>
      {note && <p className="error" role="status">{note}</p>}
      {sheets.length > 0 && <p role="status"><strong>{sheets.length} {sheets.length === 1 ? "sheet" : "sheets"} added, {total} {total === 1 ? "row" : "rows"} in total.</strong></p>}
      {sheets.length > 0 && <p><strong>Did we read your columns correctly?</strong> We matched them for you. Open a sheet to check.</p>}
      {sheets.map((s, i) => (
        <div className="sheet" key={s.name}>
        <button type="button" className="link" disabled={busy} aria-label={`Remove ${s.name}`} onClick={() => { setSheets((all) => all.filter((x) => x.name !== s.name)); setNote(""); }}>Remove</button>
        {/* Opens by itself only when something must be fixed. */}
        <details open={!guessed(s) || undefined}>
          <summary>{s.name} <span className="muted">{s.rows} {s.rows === 1 ? "row" : "rows"}</span></summary>
          <div className="fields">
            {FIELDS.map((f) => {
              const col = s.mapping[f], id = `${i}-${f}`, label = LABELS[f];
              return (
                <div key={f}>
                  <label htmlFor={id}>{label}</label>
                  <select id={id} value={col ?? ""} onChange={(e) => set(i, f, e.target.value)}>
                    <option value="">Not in this sheet</option>
                    {s.headers.map((h, k) => <option key={k} value={h}>{h || `Column ${k + 1}`}</option>)}
                  </select>
                  <small className="muted">{col ? (s.example[s.headers.indexOf(col)] ? `Example: ${s.example[s.headers.indexOf(col)]}` : "This column is empty") : "\u00A0"}</small>
                </div>
              );
            })}
          </div>
        </details>
        </div>
      ))}
      {sheets.length > 0 && (
        <>
          {!ready && <p className="error">Every sheet needs a Company or a Person column. Pick one above to continue.</p>}
          <button disabled={!ready || busy} onClick={() => start(() => importSheets(sheets.map(({ name, csv, mapping }) => ({ name, csv, mapping }))))}>{busy ? "Looking for duplicates…" : sheets.length === 1 ? "Find duplicates" : `Find duplicates across ${sheets.length} sheets`}</button>
          <p className="muted">Nothing is saved to your clean list yet.</p>
        </>
      )}
    </>
  );
}
