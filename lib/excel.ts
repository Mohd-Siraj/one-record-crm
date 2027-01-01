import Papa from "papaparse";

type Cell = string | number | boolean | Date | null;
export interface Tab { sheet: string; data: Cell[][] }

const pad = (n: number) => String(n).padStart(2, "0");
function cellText(c: Cell | undefined): string {
  if (c === null || c === undefined) return "";
  if (c instanceof Date) return `${c.getUTCFullYear()}-${pad(c.getUTCMonth() + 1)}-${pad(c.getUTCDate())}`;
  return String(c);
}

/** Turns each filled tab of an Excel file into a CSV, so Excel and CSV go through exactly the same steps. Row numbers stay the same. */
export function tabsToCsv(file: string, tabs: Tab[]): { name: string; csv: string }[] {
  const filled = tabs.filter((t) => t.data.some((row) => row.some((c) => cellText(c).trim())));
  return filled.map((t) => {
    const width = Math.max(...t.data.map((row) => row.length));
    const rows = t.data.map((row) => Array.from({ length: width }, (_, i) => cellText(row[i])));
    return { name: filled.length === 1 ? file : `${file} ${t.sheet}`, csv: Papa.unparse(rows) };
  });
}
