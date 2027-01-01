import { describe, expect, it } from "vitest";
import { buildPlan } from "../lib/match.ts";
import { companyKey, normalizeEmail, parseOptOut, personKey, websiteDomain } from "../lib/normalize.ts";
import { parseSheet } from "../lib/sheet.ts";

const H = "Company,Website,Contact,Email,Owner,Consent,Opt out";
const rows = (...lines: string[]) => parseSheet("s", [H, ...lines].join("\n")).records;

describe("cleaning", () => {
  it("ignores case, spacing, accents and legal suffixes", () => {
    expect(new Set(["CoinDCX", "Coin DCX Pvt. Ltd.", " COINDCX Private Limited "].map(companyKey)).size).toBe(1);
    expect(companyKey("Cinépolis")).toBe("cinepolis");
  });
  it("handles titles and reversed names", () => {
    expect(personKey("Dr. Dipesh Shah")).toBe(personKey("Shah, Dipesh"));
  });
  it("never treats shared sites as a company domain", () => {
    expect(websiteDomain("https://linkedin.com/company/x")).toBeNull();
    expect(websiteDomain("https://www.pwc.co.uk/x")).toBe("pwc.co.uk");
  });
  it("rejects broken emails and reads unclear opt-outs as opt-outs", () => {
    expect(normalizeEmail("a@wazirx")).toBeNull();
    expect(parseOptOut("please remove")).toEqual({ value: true, unclear: true });
  });
});

describe("sheets", () => {
  it("skips blank rows and repeated headers but keeps real row numbers", () => {
    const p = parseSheet("s", [H, "A,,,,,,", ",,,,,,", H, "B,,,,,,"].join("\n"));
    expect(p.records.map((r) => r.id)).toEqual(["s:2", "s:5"]);
    expect(p.skipped).toBe(1);
  });
});

describe("companies", () => {
  it("does not merge on gmail", () => {
    expect(buildPlan(rows("Alpha,,A B,a@gmail.com,,,", "Zeta,,C D,c@gmail.com,,,")).companies).toHaveLength(2);
  });
  it("asks when one name has two domains, and does not let a third row bridge them", () => {
    const p = buildPlan(rows("Polygon,polygon.technology,,,,,", "Polygon,polygon.com,,,,,", "Polygon,,,,,,"));
    expect(p.companies).toHaveLength(3);
    expect(p.reviews).toHaveLength(3);
  });
  it("does not guess between two similarly named companies when a row has only a name", () => {
    const p = buildPlan(rows("Polygon,,,,,,", "Polygon,polygon.com,,,,,", "Polygon Labs,polygon.technology,,,,,"));
    expect(p.merges).toHaveLength(0);
    expect(p.reviews).toHaveLength(3);
  });
  it("asks when a domain matches but the names do not", () => {
    const p = buildPlan(rows("PwC,pwc.in,,,,,", "PricewaterhouseCoopers,pwc.in,,,,,"));
    expect(p.merges).toHaveLength(0);
    expect(p.reviews[0]!.reason).toContain("names do not match");
  });
  it("obeys people: 'same' merges, 'different' blocks even an automatic merge", () => {
    const r = rows("PwC,pwc.in,,,,,", "PricewaterhouseCoopers,pwc.in,,,,,");
    expect(buildPlan(r, [{ kind: "company", a: "s:2", b: "s:3", verdict: "same" }]).companies).toHaveLength(1);
    const q = buildPlan(rows("Acme,acme.com,,,,,", "Acme,acme.com,,,,,"), [{ kind: "company", a: "s:2", b: "s:3", verdict: "different" }]);
    expect(q.companies).toHaveLength(2);
    expect(q.reviews).toHaveLength(0);
  });
});

describe("contacts", () => {
  it("does not merge two people who share a name at different companies", () => {
    const p = buildPlan(rows("CoinSwitch,,Ashish Singhal,,,,", "IBDIC,,Ashish Singhal,,,,"));
    expect(p.contacts).toHaveLength(2);
    expect(p.reviews.filter((r) => r.kind === "contact")).toHaveLength(1);
  });
  it("does not merge people through a shared inbox", () => {
    const p = buildPlan(rows("Acme,acme.com,A B,info@acme.com,,,", "Acme,acme.com,C D,info@acme.com,,,"));
    expect(p.contacts).toHaveLength(2);
  });
  it("lets an opt-out on any row win over consent, in either order", () => {
    const a = "Acme,acme.com,A B,a@acme.com,,yes,", b = "Acme,acme.com,A B,a@acme.com,,yes,yes";
    for (const r of [rows(a, b), rows(b, a)]) expect(buildPlan(r).contacts).toMatchObject([{ optedOut: true, consent: "no" }]);
  });
  it("warns when an opt-out sits on one side of an open question", () => {
    const p = buildPlan(rows("Acme,acme.com,A B,a@acme.com,,yes,", "Acme,acme.com,A B,a2@acme.com,,yes,yes"));
    expect(p.reviews[0]).toMatchObject({ kind: "contact", optOutAtRisk: true });
  });
});
