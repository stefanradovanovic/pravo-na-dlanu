import assert from "node:assert/strict";
import test from "node:test";
import { rankDeputies } from "../src/app/institucije/skupstina/deputy-ranking";

test("equal points share a place and deputies without ratings still appear", () => {
  const members = ["Абел", "Ана", "Бојан", "Вера", "Горан", "Душан"].map(
    (name) => ({
      id: name,
      name,
    }),
  );
  const totals = [
    { memberId: "Вера", sum: 8, count: 2, warnings: 1 },
    { memberId: "Душан", sum: 0, count: 0, warnings: 4 },
    { memberId: "Ана", sum: 8, count: 1, warnings: 3 },
    { memberId: "Бојан", sum: 6, count: 1 },
    { memberId: "Горан", sum: 0, count: 1 },
  ];
  assert.deepEqual(
    rankDeputies(members, totals).map(
      ({ name, place, sum, count, warnings }) => [
        name,
        place,
        sum,
        count,
        warnings,
      ],
    ),
    [
      ["Ана", 1, 8, 1, 3],
      ["Вера", 1, 8, 2, 1],
      ["Бојан", 3, 6, 1, 0],
      ["Горан", 4, 0, 1, 0],
      ["Душан", null, 0, 0, 4],
      ["Абел", null, 0, 0, 0],
    ],
  );
});
