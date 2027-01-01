"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const STEPS = [
  { href: "/", name: "Add sheets", what: "Upload your lists" },
  { href: "/review", name: "Answer questions", what: "Same or different?" },
  { href: "/records", name: "Get the clean list", what: "View and download" },
];
export function Steps() {
  const path = usePathname();
  return (
    <nav aria-label="Steps"><ol className="steps">{STEPS.map((s, i) => (
      <li key={s.href}><Link href={s.href} aria-current={path === s.href ? "step" : undefined}>
        <b>{i + 1}</b><span>{s.name}<small>{s.what}</small></span>
      </Link></li>
    ))}</ol></nav>
  );
}
