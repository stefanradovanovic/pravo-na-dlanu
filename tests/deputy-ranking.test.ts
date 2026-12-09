import assert from "node:assert/strict";
import test from "node:test";
import { rankDeputies } from "../src/app/institucije/skupstina/deputy-ranking";

test("each warning affects net points and higher averages break ties", () => {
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
      ["Вера", 2, 7, 2, 1, 6],
      ["Горан", 3, 0, 1, 0, 0],
      ["Душан", 4, 0, 0, 1, -1],
      ["Ана", 5, 2, 1, 4, -2],
      ["Ђорђе", 6, 0, 0, 2, -2],
      ["Абел", null, 0, 0, 0, 0],
    ],
  );
});

test("fewer warnings break equal averages and shared silver leaves bronze next", () => {
  const totals = [
    { memberId: "Ана", sum: 8, count: 2, warnings: 4 },
    { memberId: "Вера", sum: 4, count: 1 },
    { memberId: "Бојан", sum: 4, count: 1 },
    { memberId: "Горан", sum: 5, count: 1, warnings: 1 },
  ];
  const members = totals.map(({ memberId }) => ({
    id: memberId,
    name: memberId,
  }));
  assert.deepEqual(
    rankDeputies(members, totals).map(({ name, place }) => [name, place]),
    [
      ["Горан", 1],
      ["Бојан", 2],
      ["Вера", 2],
      ["Ана", 3],
    ],
  );
});
