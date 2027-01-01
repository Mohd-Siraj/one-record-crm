"use server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { redirect } from "next/navigation";
import type { Kind } from "../lib/match.ts";
import { SAMPLE_SHEETS } from "../lib/samples.ts";
import { FIELDS, type Mapping } from "../lib/sheet.ts";
import { getDb } from "./db.ts";
import { approve, clearDecision, decide, discardDraft, openSheets, removeSheet, undoLatest, type Upload } from "../lib/store.ts";

/** Runs a change, then goes to the next page, or back with a readable message. */
async function run(back: string, next: string, work: () => Promise<unknown>) {
  let to = next;
  try {
    await work();
  } catch (e) {
    console.error(e);
    to = `${back}?error=${encodeURIComponent(e instanceof Error ? e.message : "Something went wrong")}`;
  }
  redirect(to);
}
const text = (f: FormData, k: string) => String(f.get(k) ?? "");
function kindOf(f: FormData): Kind {
  const k = text(f, "kind");
  if (k !== "company" && k !== "contact") throw new Error("Unknown record type");
  return k;
}

export async function importSheets(uploads: Upload[]): Promise<void> {
  await run("/", "/review", async () => {
    // Server actions are public endpoints, so the shape is checked again here.
    const checked = uploads.map((u): Upload => {
      const mapping: Mapping = {};
      for (const f of FIELDS) if (typeof u.mapping?.[f] === "string" && u.mapping[f]) mapping[f] = u.mapping[f];
      return { name: String(u.name).replace(/[/:]/g, "-").slice(0, 80), csv: String(u.csv), mapping };
    });
    await openSheets(await getDb(true), checked);
  });
}
export async function importSamples(): Promise<void> {
  await run("/", "/review", async () =>
    openSheets(await getDb(true), SAMPLE_SHEETS.map((name) => ({ name, csv: readFileSync(path.join(process.cwd(), "data/samples", `${name}.csv`), "utf8") }))));
}
export async function removeOpenSheet(f: FormData): Promise<void> {
  await run("/", "/", async () => removeSheet(await getDb(true), text(f, "name")));
}
export async function answer(f: FormData): Promise<void> {
  // The answered question leaves the list, so the same position now holds the next one.
  const at = Number.parseInt(text(f, "at"), 10) || 0;
  await run("/review", at ? `/review?at=${at}` : "/review", async () => {
    const verdict = text(f, "verdict");
    if (verdict !== "same" && verdict !== "different") throw new Error("Unknown answer");
    await decide(await getDb(true), { kind: kindOf(f), a: text(f, "a"), b: text(f, "b"), verdict }, "Reviewer");
  });
}
export async function clearAnswer(f: FormData): Promise<void> {
  await run("/review", "/review", async () => clearDecision(await getDb(true), kindOf(f), text(f, "a"), text(f, "b")));
}
export async function approveImport(f: FormData): Promise<void> {
  await run("/review", "/records?saved=1", async () =>
    approve(await getDb(true), text(f, "by"), { id: text(f, "id"), version: text(f, "version"), openQuestions: Number(text(f, "open")), decisions: Number(text(f, "decisions")) }));
}
export async function discard(): Promise<void> {
  await run("/review", "/", async () => discardDraft(await getDb(true)));
}
export async function undo(): Promise<void> {
  await run("/", "/review", async () => undoLatest(await getDb(true)));
}
