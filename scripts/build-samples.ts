// Splits data/labelled into the sheets a user uploads and a separate answer key,
// so the matching engine can never see the answers.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import Papa from "papaparse";

mkdirSync("data/samples", { recursive: true });
const key = [["record_id", "company_truth", "contact_truth"]];
for (const sheet of ["sponsors", "speakers", "ticket-buyers"]) {
  const rows = Papa.parse<string[]>(readFileSync(`data/labelled/${sheet}.csv`, "utf8").trimEnd()).data;
  writeFileSync(`data/samples/${sheet}.csv`, Papa.unparse(rows.map((r) => r.slice(0, -2)), { newline: "\n" }) + "\n");
  rows.forEach((r, i) => {
    if (i && r.slice(-2).some(Boolean)) key.push([`${sheet}:${i + 1}`, ...r.slice(-2)]);
  });
}
writeFileSync("data/answer-key.csv", Papa.unparse(key, { newline: "\n" }) + "\n");
console.log(`Wrote 3 sheets and ${key.length - 1} labelled rows`);
