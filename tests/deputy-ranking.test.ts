import assert from "node:assert/strict";
import test from "node:test";
import {
  rankDeputies,
  ratingIncreases,
  type CardRatingSnapshot,
} from "../src/app/institucije/skupstina/deputy-ranking";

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
