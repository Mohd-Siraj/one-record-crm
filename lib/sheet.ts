import Papa from "papaparse";
import { clean, emailDomain, normalizeEmail, parseConsent, parseOptOut, websiteDomain, type Consent } from "./normalize.ts";

export const FIELDS = ["company", "website", "contact", "email", "role", "owner", "consent", "optOut"] as const;
export type Field = (typeof FIELDS)[number];
export type Mapping = Partial<Record<Field, string>>;

export interface SourceRecord {
  id: string; // "sponsors:5" = sheet and spreadsheet row number
  sheet: string;
  row: number;
  raw: Record<string, string>;
  company: string;
  domain: string | null;
  contact: string;
  email: string | null;
  role: string;
  owner: string;
  consent: Consent;
  optOut: boolean;
}
export interface Issue { recordId: string; message: string }
export interface ParsedSheet { records: SourceRecord[]; issues: Issue[]; skipped: number }

const HEADERS: Record<Field, string[]> = {
  company: ["company", "company name", "sponsor", "sponsor name", "organisation", "organization", "org"],
  website: ["website", "url", "web", "site", "company website"],
  contact: ["contact", "contact name", "poc", "name", "speaker", "speaker name", "full name", "attendee"],
  email: ["email", "e-mail", "email address", "poc email", "work email"],
  role: ["role", "title", "designation", "job title"],
  owner: ["owner", "account owner", "handled by", "ibw owner"],
  consent: ["consent", "marketing consent", "ok to email", "ok to email?"],
  optOut: ["opt out", "opt-out", "opted out", "unsubscribed", "do not contact"],
};

/** First guess at which column is which. The user can correct it on the import screen. */
export function guessMapping(headers: string[]): Mapping {
  const mapping: Mapping = {};
  for (const field of FIELDS) {
    const hit = headers.find((h) => HEADERS[field].includes(clean(h).toLowerCase()));
    if (hit !== undefined) mapping[field] = hit;
  }
  return mapping;
}

/** Adds newly chosen sheets to the ones already there. Exact copies are left out, and a repeated name gets a number. */
export function addSheets<T extends { name: string; csv: string }>(have: T[], added: T[]): { sheets: T[]; copies: string[] } {
  const sheets = [...have];
  const copies: string[] = [];
  for (const s of added) {
    if (sheets.some((x) => x.csv === s.csv)) { copies.push(s.name); continue; }
    let name = s.name;
    for (let n = 2; sheets.some((x) => x.name === name); n++) name = `${s.name} (${n})`;
    sheets.push({ ...s, name });
  }
  return { sheets, copies };
}

export function parseSheet(sheet: string, csv: string, override?: Mapping): ParsedSheet {
  const rows = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ""), { skipEmptyLines: false }).data;
  const headers = rows[0] ?? [];
  const mapping = override ?? guessMapping(headers);
  if (!mapping.company && !mapping.contact) throw new Error(`${sheet}: no company or contact column found`);

  const out: ParsedSheet = { records: [], issues: [], skipped: 0 };
  rows.slice(1).forEach((cells, i) => {
    const row = i + 2;
    if (cells.every((c) => !clean(c))) return; // blank spacer row
    if (cells.every((c, k) => clean(c) === clean(headers[k]))) { // header pasted again
      out.skipped++;
      out.issues.push({ recordId: `${sheet}:${row}`, message: "Skipped: the headings are repeated here" });
      return;
    }
    const id = `${sheet}:${row}`;
    const raw = Object.fromEntries(headers.map((h, k) => [h, cells[k] ?? ""]));
    const get = (f: Field) => (mapping[f] ? clean(raw[mapping[f]]) : "");
    const flag = (message: string) => out.issues.push({ recordId: id, message });

    const company = get("company");
    const contact = get("contact");
    if (!company && !contact) {
      out.skipped++;
      return flag("Skipped: no company and no contact name");
    }
    const email = normalizeEmail(get("email"));
    if (get("email") && !email) flag(`Email "${get("email")}" is not valid, so it was left out`);
    if (!company) flag("No company given: contact kept without one");
    const consent = parseConsent(get("consent"));
    if (consent.unclear) flag(`Consent "${get("consent")}" is unclear, so it is treated as unknown`);
    const optOut = parseOptOut(get("optOut"));
    if (optOut.unclear) flag(`Opt-out "${get("optOut")}" is unclear, so it is treated as opted out`);

    out.records.push({
      id, sheet, row, raw, company, contact, email,
      domain: company ? (websiteDomain(get("website")) ?? emailDomain(email)) : null,
      role: get("role"), owner: get("owner"), consent: consent.value, optOut: optOut.value,
    });
  });
  return out;
}
