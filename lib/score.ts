import type { Decision, Kind, Plan } from "./match.ts";

export type Truth = Map<string, string>;
export interface Score { truePairs: number; found: number; wrong: [string, string][]; inReview: number; missed: [string, string][] }

/** Compares every pair of rows with the answer key. */
export function score(plan: Plan, truth: Truth, kind: Kind): Score {
  const group = new Map<string, number>();
  (kind === "company" ? plan.companies : plan.contacts).forEach((g, i) => g.records.forEach((id) => group.set(id, i)));
  const asked = new Set<string>();
  for (const r of plan.reviews) if (r.kind === kind) for (const a of r.groupA) for (const b of r.groupB) asked.add(`${a}|${b}`).add(`${b}|${a}`);
  const s: Score = { truePairs: 0, found: 0, wrong: [], inReview: 0, missed: [] };
  const ids = [...group.keys()];
  ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => {
    if (!truth.get(a) || !truth.get(b)) throw new Error(`No answer key label for ${kind} ${a} or ${b}`);
    const same = truth.get(a) === truth.get(b), merged = group.get(a) === group.get(b);
    if (same) s.truePairs++;
    if (merged && same) s.found++;
    else if (merged) s.wrong.push([a, b]);
    else if (same && asked.has(`${a}|${b}`)) s.inReview++;
    else if (same) s.missed.push([a, b]);
  }));
  return s;
}

/** Answers one round of review questions from the answer key, as a careful person would. */
export function answerFrom(plan: Plan, truth: Record<Kind, Truth>): Decision[] {
  return plan.reviews.filter((r) => !r.waitsOnCompany).map(({ kind, a, b }) => ({ kind, a, b, verdict: truth[kind].get(a) === truth[kind].get(b) ? "same" : "different" }));
}
