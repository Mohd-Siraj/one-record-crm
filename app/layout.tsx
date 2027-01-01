import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Steps } from "./steps.tsx";

export const metadata: Metadata = { title: "One Record CRM", description: "Turn messy contact sheets into one clean list" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en"><body>
      <header><strong>One Record</strong><Steps /></header>
      <main>{children}</main>
    </body></html>
  );
}
