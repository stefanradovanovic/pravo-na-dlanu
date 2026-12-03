import assert from "node:assert/strict";
import test from "node:test";
import {
  rankDeputies,
  ratingIncreases,
  type CardRatingSnapshot,
} from "../src/app/institucije/skupstina/deputy-ranking";

test("each recorded warning affects rank and equal net points share a place", () => {
  const members = ["Абел", "Ана", "Бојан", "Вера", "Горан", "Душан"].map(
    (name) => ({
      id: name,
      name,
    }),
  );
  const totals = [
    { memberId: "Вера", sum: 7, count: 2, warnings: 1 },
    { memberId: "Душан", sum: 0, count: 0, warnings: 4 },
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
      ["Ана", 4, 2, 1, 4, -2],
      ["Душан", null, 0, 0, 4, -4],
      ["Абел", null, 0, 0, 0, 0],
    ],
  );
});

test("3D rating notices use only point and warning increases in the same week", () => {
  const previous: CardRatingSnapshot = {
    weekStart: 1,
    cards: new Map([
      ["1", { place: 1, sum: 10, count: 1, warnings: 1 }],
      ["2", { place: 2, sum: 5, count: 1, warnings: 0 }],
      ["3", { place: 3, sum: 3, count: 2, warnings: 2 }],
    ]),
  };
  const next: CardRatingSnapshot = {
    weekStart: 1,
    cards: new Map([
      ["1", { place: 2, sum: 10, count: 1, warnings: 1 }],
      ["2", { place: 1, sum: 15, count: 2, warnings: 0 }],
      ["3", { place: 3, sum: 1, count: 1, warnings: 1 }],
      ["4", { place: null, sum: 0, count: 0, warnings: 2 }],
      ["5", { place: 4, sum: 0, count: 1, warnings: 0 }],
    ]),
  };
  assert.deepEqual(ratingIncreases(previous, next), [
    { memberId: "2", points: 10, warnings: 0 },
    { memberId: "4", points: null, warnings: 2 },
    { memberId: "5", points: 0, warnings: 0 },
  ]);
  assert.deepEqual(ratingIncreases(undefined, next), []);
  assert.deepEqual(ratingIncreases(previous, { ...next, weekStart: 2 }), []);
});
