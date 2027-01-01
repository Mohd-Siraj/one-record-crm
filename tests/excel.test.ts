import { readFileSync } from "node:fs";
import readExcel from "read-excel-file/node";
import { expect, it } from "vitest";
import { tabsToCsv } from "../lib/excel.ts";
import { SAMPLE_SHEETS } from "../lib/samples.ts";
import { parseSheet } from "../lib/sheet.ts";

it("reads an Excel file with three tabs exactly like the three CSV files", async () => {
  const sheets = tabsToCsv("all", await readExcel("data/samples/all-sheets.xlsx", { trim: false }));
  expect(sheets.map((s) => s.name)).toEqual(SAMPLE_SHEETS.map((s) => `all ${s}`));
  sheets.forEach((s, i) => {
    const name = SAMPLE_SHEETS[i]!;
    expect(parseSheet(name, s.csv)).toEqual(parseSheet(name, readFileSync(`data/samples/${name}.csv`, "utf8")));
  });
});

it("keeps row numbers, reads ticked boxes and dates, and ignores empty tabs", () => {
  const sheets = tabsToCsv("list", [
    { sheet: "One", data: [["Company", "Opt out", "Added"], [null, null, null], ["Acme, Inc", true, new Date(Date.UTC(2026, 10, 2))], [42]] },
    { sheet: "Empty", data: [[null, " "]] },
  ]);
  expect(sheets.map((s) => s.name)).toEqual(["list"]);
  const { records } = parseSheet("list", sheets[0]!.csv);
  expect(records).toMatchObject([{ row: 3, company: "Acme, Inc", optOut: true, raw: { Added: "2026-11-02" } }, { row: 4, company: "42", optOut: false }]);
});
