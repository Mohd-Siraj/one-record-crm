import { expect, test } from "vitest";
import { addSheets } from "../lib/sheet.ts";

const sheet = (name: string, csv: string) => ({ name, csv });

test("adding sheets keeps the ones already chosen", () => {
  const { sheets, copies } = addSheets([sheet("sponsors", "a")], [sheet("speakers", "b"), sheet("tickets", "c")]);
  expect(sheets.map((s) => s.name)).toEqual(["sponsors", "speakers", "tickets"]);
  expect(copies).toEqual([]);
});
test("an exact copy is left out, but a different sheet with the same name is kept", () => {
  const { sheets, copies } = addSheets([sheet("list", "a")], [sheet("list", "a"), sheet("list", "b"), sheet("list", "c")]);
  expect(sheets.map((s) => s.name)).toEqual(["list", "list (2)", "list (3)"]);
  expect(copies).toEqual(["list"]);
});
