import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HOSTED } from "./db.ts";
import "./globals.css";
import { Steps } from "./steps.tsx";

export const metadata: Metadata = { title: "One Record CRM", description: "Turn messy contact sheets into one clean list" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en"><body>
      <header><strong>One Record</strong><Steps /></header>
      {HOSTED && <p className="demo">Demo: only you can see your sheets here. They are cleared after about a week, so please don’t upload real contacts.</p>}
      <main>{children}</main>
    </body></html>
  );
}
