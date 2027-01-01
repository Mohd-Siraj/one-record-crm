import { expect, it } from "vitest";
import { explain } from "../lib/explain.ts";
import { buildPlan } from "../lib/match.ts";
import { loadSamples } from "../lib/samples.ts";

it("explains questions in plain words, without internal terms", () => {
  const reviews = buildPlan(loadSamples().records).reviews;
  for (const r of reviews) expect(Object.values(explain(r)).join(" ")).not.toMatch(/domain|undefined/);
  const why = (start: string) => explain(reviews.find((r) => r.reason.startsWith(start))!).why;
  expect(why("Same domain")).toContain("share a web address");
  expect(why("Same name at different companies")).toContain("companies are different");
  expect(why("Same name and company")).toContain("emails are different");
  expect(why("Same surname")).toContain("initial");
});
