import assert from "node:assert/strict";
import test from "node:test";
import { rankDeputies } from "../src/app/institucije/skupstina/deputy-ranking";

test("each recorded warning affects rank and equal net points share a place", () => {
  const members = [
    "Абел",
    "Ана",
    "Бојан",
    "Вера",
    "Горан",
    "Душан",
    "Ђорђе",
  ].map((name) => ({
    id: name,
    name,
  }));
  const totals = [
    { memberId: "Вера", sum: 7, count: 2, warnings: 1 },
    { memberId: "Душан", sum: 0, count: 0, warnings: 1 },
    { memberId: "Ђорђе", sum: 0, count: 0, warnings: 2 },
    { memberId: "Ана", sum: 2, count: 1, warnings: 4, rankingWarnings: 3 },
    { memberId: "Бојан", sum: 6, count: 1 },
    { memberId: "Горан", sum: 0, count: 1 },
  ];
  assert.deepEqual(
    rankDeputies(members, totals).map(
      ({ name, place, sum, count, warnings, netPoints }) => [
        name,
        place,
        sum,
        count,
        warnings,
        netPoints,
      ],
    ),
    [
      ["Бојан", 1, 6, 1, 0, 6],
      ["Вера", 1, 7, 2, 1, 6],
      ["Горан", 3, 0, 1, 0, 0],
      ["Душан", 4, 0, 0, 1, -1],
      ["Ана", 5, 2, 1, 4, -2],
      ["Ђорђе", 5, 0, 0, 2, -2],
      ["Абел", null, 0, 0, 0, 0],
    ],
  );
});
