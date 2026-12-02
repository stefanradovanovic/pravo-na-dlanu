import assert from "node:assert/strict";
import test from "node:test";
import { rankDeputies } from "../src/app/institucije/skupstina/deputy-ranking";

test("equal points share a place and warning-only deputies do not occupy one", () => {
  const members = ["Ана", "Бојан", "Вера", "Душан"].map((name) => ({
    id: name,
    name,
  }));
  const totals = [
    { memberId: "Вера", sum: 8, count: 2, warnings: 1 },
    { memberId: "Душан", sum: 0, count: 0, warnings: 4 },
    { memberId: "Ана", sum: 8, count: 1, warnings: 3 },
    { memberId: "Бојан", sum: 6, count: 1 },
  ];
  assert.deepEqual(
    rankDeputies(members, totals).map(({ name, place, warnings }) => [
      name,
      place,
      warnings,
    ]),
    [
      ["Ана", 1, 3],
      ["Вера", 1, 1],
      ["Бојан", 3, 0],
      ["Душан", null, 4],
    ],
  );
});
