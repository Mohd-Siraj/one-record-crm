import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { buildPlan, type Decision, type Kind } from "../lib/match.ts";
import { loadSamples } from "../lib/samples.ts";
import { answerFrom, score, type Truth } from "../lib/score.ts";

const holdout = process.argv[2] === "holdout";
const { records } = loadSamples(holdout ? "data/holdout" : "data/samples");
// Holdout sheets carry their answers in two extra columns, which the matcher never reads.
const key = !holdout ? Papa.parse<Record<string, string>>(readFileSync("data/answer-key.csv", "utf8"), { header: true, skipEmptyLines: true }).data : records.map((r) => ({ record_id: r.id, company_truth: r.raw.company_truth, contact_truth: r.raw.contact_truth }));
const truth: Record<Kind, Truth> = {
  company: new Map(key.map((k) => [k.record_id!, k.company_truth!])),
  contact: new Map(key.map((k) => [k.record_id!, k.contact_truth!])),
};
let decisions: Decision[] = [];
let plan = buildPlan(records);
const show = (title: string) => {
  console.log(`\n${title}`);
  for (const kind of ["company", "contact"] as const) {
    const s = score(plan, truth[kind], kind);
    console.log(`  ${kind}: ${s.truePairs} true pairs | merged ${s.found} | wrong ${s.wrong.length} | sent to review ${s.inReview} | missed ${s.missed.length}`);
    for (const [label, ps] of [["WRONG", s.wrong], ["MISSED", s.missed]] as const) for (const p of ps) console.log(`    ${label} ${p.join(" + ")}`);
    if (s.wrong.length) process.exitCode = 1;
  }
};
console.log(`${records.length} rows`);
show("Rules only");
for (const r of plan.reviews) console.log(`  ? ${r.kind} ${r.a} / ${r.b}: ${r.reason}${r.waitsOnCompany ? " [waits on company]" : ""}${r.optOutAtRisk ? " [OPT-OUT]" : ""}`);
let asked = 0;
for (let i = 0; i < 10; i++) {
  const next = answerFrom(plan, truth);
  if (!next.length) break;
  asked += next.length;
  decisions = [...decisions, ...next];
  plan = buildPlan(records, decisions);
}
show(`After ${asked} review questions answered from the key (${plan.reviews.length} left)`);
console.log(`\n${plan.companies.length} companies, ${plan.contacts.length} contacts`);
