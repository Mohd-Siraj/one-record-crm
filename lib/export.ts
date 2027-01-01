import Papa from "papaparse";
import type { CompanyRow, ContactRow, Workspace } from "./store.ts";

/** Stops a spreadsheet from running a cell such as =HYPERLINK(...) that came from an uploaded sheet. */
const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const yes = (b: boolean) => (b ? "yes" : "no");
const csv = (rows: Record<string, string>[], fields: string[]) =>
  "\uFEFF" + Papa.unparse({ fields, data: rows.map((r) => fields.map((f) => safe(r[f] ?? ""))) }, { newline: "\r\n" }) + "\r\n";

export const companiesCsv = (rows: CompanyRow[]) =>
  csv(rows.map((c) => ({ company_id: c.id, name: c.name, domain: c.domain ?? "", owner: c.owner, opted_out: yes(c.opted_out), also_known_as: c.aliases.join("; ") })),
    ["company_id", "name", "domain", "owner", "opted_out", "also_known_as"]);

export const contactsCsv = (rows: ContactRow[]) =>
  csv(rows.map((c) => ({ contact_id: c.id, name: c.name, email: c.email ?? "", role: c.role, company_id: c.company_id ?? "", company: c.company ?? "", owner: c.owner, consent: c.consent, opted_out: yes(c.opted_out), on_hold: yes(c.on_hold), can_email: yes(c.can_email) })),
    ["contact_id", "name", "email", "role", "company_id", "company", "owner", "consent", "opted_out", "on_hold", "can_email"]);

export const rowLabel = (id: string) => id.replace(/^.*\//, "").replace(/:(\d+)$/, " row $1");

export function reportMarkdown(w: Workspace): string {
  const by = new Map(w.records.map((r) => [r.id, r]));
  const line = (s: string) => s.replace(/[\r\n]+/g, " ");
  const { companies, contacts, reviews, merges } = w.plan;
  const why = (ids: string[], kind: string) => [...new Set(merges.filter((m) => m.kind === kind && ids.includes(m.a)).map((m) => m.reason))].join("; ");
  const out = [
    "# Import report", "",
    `${w.records.length} rows became ${companies.length} companies and ${contacts.length} contacts. ${w.skipped} rows were skipped. ${reviews.length} questions are still open.`, "",
    "## Merged companies", "",
    ...companies.filter((c) => c.records.length > 1).map((c) => `- **${c.name}** from ${c.records.map((id) => `${rowLabel(id)} ("${by.get(id)!.company}")`).join(", ")}. ${why(c.records, "company")}`), "",
    "## Merged contacts", "",
    ...contacts.filter((c) => c.records.length > 1).map((c) => `- **${c.name}** from ${c.records.map(rowLabel).join(", ")}. ${why(c.records, "contact")}`), "",
    "## Needs a person to decide", "",
    ...(reviews.length ? reviews.map((r) => {
      const n = (id: string) => `${r.kind === "company" ? by.get(id)!.company : `${by.get(id)!.contact}, ${by.get(id)!.company || "no company"}`} (${rowLabel(id)})`;
      return `- ${n(r.a)} and ${n(r.b)}: ${r.reason}${r.optOutAtRisk ? ". On hold: one of them opted out" : ""}`;
    }) : ["Nothing."]), "",
    "## Problems found in the sheets", "",
    ...(w.issues.length ? w.issues.map((i) => `- ${rowLabel(i.recordId)}: ${i.message}`) : ["Nothing."]), "",
  ];
  return out.map(line).join("\n");
}
