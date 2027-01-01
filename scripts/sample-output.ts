// Runs the sample sheets through the same import, review and approve steps as the app,
// answering the questions from the answer key, and saves the exports.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import Papa from "papaparse";
import { openDb } from "../lib/db.ts";
import { companiesCsv, contactsCsv, reportMarkdown } from "../lib/export.ts";
import { SAMPLE_SHEETS } from "../lib/samples.ts";
import { answerFrom } from "../lib/score.ts";
import { approve, decide, draftVersion, listCompanies, listContacts, loadWorkspace, openSheets } from "../lib/store.ts";

const db = await openDb();
const id = await openSheets(db, SAMPLE_SHEETS.map((name) => ({ name, csv: readFileSync(`data/samples/${name}.csv`, "utf8") })));
const key = Papa.parse<Record<string, string>>(readFileSync("data/answer-key.csv", "utf8"), { header: true, skipEmptyLines: true }).data;
const truth = {
  company: new Map(key.map((k) => [`${id}/${k.record_id}`, k.company_truth!])),
  contact: new Map(key.map((k) => [`${id}/${k.record_id}`, k.contact_truth!])),
};
const out = "data/sample-output";
mkdirSync(out, { recursive: true });
let w = await loadWorkspace(db, true);
writeFileSync(`${out}/report-before-review.md`, reportMarkdown(w));
for (let round = 0; round < 10 && w.plan.reviews.length; round++) {
  for (const d of answerFrom(w.plan, truth)) await decide(db, d, "answer key");
  w = await loadWorkspace(db, true);
}
await approve(db, "Sample run", { id, version: await draftVersion(db), openQuestions: w.plan.reviews.length, decisions: w.decisions.length });
writeFileSync(`${out}/companies.csv`, companiesCsv(await listCompanies(db)));
writeFileSync(`${out}/contacts.csv`, contactsCsv(await listContacts(db)));
writeFileSync(`${out}/report.md`, reportMarkdown(await loadWorkspace(db, false)));
console.log(`${w.plan.companies.length} companies, ${w.plan.contacts.length} contacts, ${w.plan.reviews.length} open questions`);
await db.close();
