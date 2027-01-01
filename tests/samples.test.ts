import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { expect, it } from "vitest";
import { buildPlan } from "../lib/match.ts";
import { loadSamples } from "../lib/samples.ts";
import { score } from "../lib/score.ts";

it("makes no wrong merges on the labelled sample sheets", () => {
  const key = Papa.parse<Record<string, string>>(readFileSync("data/answer-key.csv", "utf8"), { header: true, skipEmptyLines: true }).data;
  const plan = buildPlan(loadSamples().records);
  expect(score(plan, new Map(key.map((k) => [k.record_id!, k.company_truth!])), "company").wrong).toEqual([]);
  expect(score(plan, new Map(key.map((k) => [k.record_id!, k.contact_truth!])), "contact").wrong).toEqual([]);
});
