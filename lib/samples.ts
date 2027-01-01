import { readFileSync } from "node:fs";
import path from "node:path";
import { parseSheet } from "./sheet.ts";

export const SAMPLE_SHEETS = ["sponsors", "speakers", "ticket-buyers"];
export function loadSamples(folder = "data/samples") {
  const sheets = SAMPLE_SHEETS.map((s) => parseSheet(s, readFileSync(path.join(process.cwd(), folder, `${s}.csv`), "utf8")));
  return { records: sheets.flatMap((s) => s.records), issues: sheets.flatMap((s) => s.issues), skipped: sheets.reduce((n, s) => n + s.skipped, 0) };
}
