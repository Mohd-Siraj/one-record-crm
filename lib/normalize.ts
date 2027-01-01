import { getDomain } from "tldts";

const LEGAL = new Set(["pvt", "private", "ltd", "limited", "inc", "llc", "llp", "plc", "corp", "pte", "gmbh"]);
const FREE_EMAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "outlook.com", "hotmail.com",
  "live.com", "icloud.com", "proton.me", "protonmail.com", "rediffmail.com",
]);
// People paste these into "website" columns. They identify a platform, not a company.
const SHARED_SITES = new Set(["linkedin.com", "x.com", "twitter.com", "t.me", "linktr.ee", "instagram.com", "facebook.com", "medium.com", "github.com", "notion.site"]);
const ROLE_INBOX = new Set(["info", "team", "hello", "contact", "admin", "sales", "marketing", "partnerships", "support", "events", "accounts", "office"]);
const PLACEHOLDER = new Set(["", "-", "--", "na", "n/a", "tbd", "tbc", "none", "nil", "null", "?"]);
const HONORIFIC = new Set(["dr", "mr", "mrs", "ms", "adv", "prof", "shri", "smt", "sir"]);

export function clean(value: string | undefined): string {
  const v = (value ?? "").normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim();
  return PLACEHOLDER.has(v.toLowerCase()) ? "" : v;
}

function words(value: string): string[] {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/&/g, " and ").replace(/['’]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** Every row is compared with every other, so the cleaned form of each name is kept. */
function remember<T>(fn: (name: string) => T): (name: string) => T {
  const seen = new Map<string, T>();
  return (name) => {
    if (!seen.has(name)) {
      if (seen.size > 20_000) seen.clear();
      seen.set(name, fn(name));
    }
    return seen.get(name)!;
  };
}

/** Company name as words, without trailing legal suffixes such as "Pvt Ltd". */
export const companyTokens = remember((name: string): string[] => {
  const t = words(name);
  while (t.length > 1 && LEGAL.has(t.at(-1)!)) t.pop();
  return t;
});
/** "Coin DCX Pvt. Ltd." and "CoinDCX" both become "coindcx". */
export const companyKey = remember((name: string) => companyTokens(name).join(""));

export function websiteDomain(value: string): string | null {
  const d = value ? getDomain(value.trim()) : null;
  return d && !SHARED_SITES.has(d) && !FREE_EMAIL.has(d) ? d : null;
}
export function normalizeEmail(value: string): string | null {
  const e = clean(value).replace(/^mailto:/i, "").toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}
export function emailDomain(email: string | null): string | null {
  return email ? websiteDomain(email.split("@")[1]!) : null;
}
export const isRoleInbox = (email: string) => ROLE_INBOX.has(email.split("@")[0]!);

export const personTokens = remember((name: string): string[] => {
  const parts = name.split(",");
  const ordered = parts.length === 2 ? `${parts[1]} ${parts[0]}` : name; // "Menon, Rajagopal"
  const t = words(ordered);
  while (t.length > 1 && HONORIFIC.has(t[0]!)) t.shift();
  return t;
});
export const personKey = remember((name: string) => personTokens(name).join(" "));

/** The set of letters in a name, packed into one number. */
const letters = remember((name: string) => {
  let bits = 0;
  for (let i = 0; i < name.length; i++) bits |= 1 << (name.charCodeAt(i) % 32);
  return bits;
});
function bitCount(n: number): number {
  let c = 0;
  for (; n; n &= n - 1) c++;
  return c;
}

/** True when at most one letter in five differs (edit distance), e.g. "coinswich" and "coinswitch". */
export function almostSame(a: string, b: string): boolean {
  const allowed = Math.floor(Math.max(a.length, b.length) / 5);
  if (Math.abs(a.length - b.length) > allowed) return false;
  // Each edit can add or remove one letter at most, so this rules out most pairs cheaply and safely.
  const x = letters(a), y = letters(b);
  if (bitCount(x & ~y) > allowed || bitCount(y & ~x) > allowed) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      row.push(v);
      if (v < best) best = v;
    }
    if (best > allowed) return false; // the distance can only grow from here
    prev = row;
  }
  return prev[b.length]! <= allowed;
}

export type Consent = "yes" | "no" | "unknown";
export function parseConsent(value: string): { value: Consent; unclear: boolean } {
  const v = clean(value).toLowerCase();
  if (["yes", "y", "true", "1", "opted in"].includes(v)) return { value: "yes", unclear: false };
  if (["no", "n", "false", "0"].includes(v)) return { value: "no", unclear: false };
  return { value: "unknown", unclear: v !== "" };
}
/** Anything we cannot read counts as an opt-out: wrongly not emailing someone is the cheaper mistake. */
export function parseOptOut(value: string): { value: boolean; unclear: boolean } {
  const v = clean(value).toLowerCase();
  if (["", "no", "n", "false", "0"].includes(v)) return { value: false, unclear: false };
  return { value: true, unclear: !["yes", "y", "true", "1", "unsubscribed", "opted out"].includes(v) };
}
