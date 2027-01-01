import type { Review } from "./match.ts";

/** Plain-language version of a matching reason: why we ask, and how to decide. */
export function explain({ kind, reason }: Pick<Review, "kind" | "reason">): { why: string; tip: string } {
  const domains = /different domains \((.+) and (.+)\)/.exec(reason);
  if (kind === "company") {
    if (reason.startsWith("Same domain")) return { why: "They share a web address (from a website or work email), but the names are different.", tip: "One may be the legal name and the other the brand. If so, they are the same company." };
    if (domains) return { why: `The names are alike, but the web addresses are different (${domains[1]} and ${domains[2]}).`, tip: "Open both websites. A company can have one site per country, but two companies can also share a name." };
    if (reason.startsWith("One name contains")) return { why: "One name is a longer version of the other.", tip: "It may be the full name, or a separate team or product. If you would keep one record for both, choose yes." };
    if (reason.startsWith("One name looks like the initials")) return { why: "One name looks like the short form of the other.", tip: "Check that the initials really stand for that company." };
    if (reason.startsWith("Names are spelled")) return { why: "The names differ by only a letter or two.", tip: "This is often a typing mistake." };
    return { why: "The names match, but more than one company could fit.", tip: "Look at the people and web addresses to see which company is meant." };
  }
  if (reason.startsWith("Same name and company")) return { why: "The name and company match, but the emails are different.", tip: "People often have a work and a personal email. Check the job title too." };
  if (reason.startsWith("Same name, but one row")) return { why: "The names match, but one entry has no company.", tip: "If the name is unusual, it is probably the same person." };
  if (reason.startsWith("Same name")) return { why: "The names match, but the companies are different.", tip: "They may have changed jobs, or be two people who share a name." };
  if (reason.startsWith("Same email")) return { why: "They use the same email, but the names are different.", tip: "It may be a shared team inbox, which means two people." };
  return { why: "They work at the same company, and the surname and first initial match.", tip: "One may be a short form, such as “S. Khan” for “Sara Khan”." };
}
