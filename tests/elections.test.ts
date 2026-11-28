import assert from "node:assert/strict";
import { test } from "node:test";
import { electionEras } from "../content/elections/archive";
import { canCompareElections, matchesElection } from "../src/lib/elections";
import { electionKinds, electionLevels } from "../src/lib/elections-types";

const elections = electionEras.flatMap(({ elections }) => elections);

test("the archive has unique records, recognized scopes, and HTTPS sources", () => {
  const ids = new Set<string>();
  for (const election of elections) {
    assert.match(election.id, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(election.id), election.id);
    ids.add(election.id);
    assert.ok(election.kind in electionKinds, election.id);
    assert.ok(election.level in electionLevels, election.id);
    assert.ok(election.title && election.outcome, election.id);
    assert.ok(election.sources.length, election.id);
    assert.equal(
      new Set(election.sources.map(({ href }) => href)).size,
      election.sources.length,
    );
    for (const { title, href } of election.sources) {
      assert.ok(title, election.id);
      assert.equal(new URL(href).protocol, "https:", election.id);
    }
  }
  assert.deepEqual(
    electionEras
      .find(({ id }) => id === "after-tito")
      ?.elections.filter(({ kind }) => kind === "delegates")
      .map(({ year }) => year),
    [1989, 1986, 1982],
  );
});

test("every general republican cycle is represented, including unsuccessful presidential elections", () => {
  const cycles = (kind: "assembly" | "president") =>
    elections
      .filter(
        (election) =>
          election.kind === kind &&
          election.level === "republic" &&
          election.year >= 1990,
      )
      .map(({ year }) => year);
  assert.deepEqual(
    cycles("assembly"),
    [
      2026, 2023, 2022, 2020, 2016, 2014, 2012, 2008, 2007, 2003, 2000, 1997,
      1993, 1992, 1990,
    ],
  );
  assert.deepEqual(
    cycles("president"),
    [2022, 2017, 2012, 2008, 2004, 2003, 2002, 2002, 1997, 1997, 1992, 1990],
  );
});

test("lookup matches Cyrillic, Latin and undecorated queries by year and kind", () => {
  const election = elections.find(({ id }) => id === "predsednik-2022")!;
  for (const query of [
    "Вучић 2022",
    "Vučić 2022",
    "Vucic 2022",
    "2022 predsednicki",
  ]) {
    assert.ok(matchesElection(election, query, "president"), query);
  }
  assert.ok(!matchesElection(election, "2020", "president"));
  assert.ok(!matchesElection(election, "2022", "assembly"));
});

test("comparison requires different elections for the same republican office", () => {
  const get = (id: string) => elections.find((election) => election.id === id)!;
  const first = get("skupstina-1990");
  assert.ok(canCompareElections(first, get("skupstina-2000")));
  assert.ok(!canCompareElections(first, first));
  assert.ok(!canCompareElections(first, get("srj-vece-gradjana-2000")));
  assert.ok(!canCompareElections(first, get("predsednik-1990")));
  assert.ok(
    !canCompareElections(
      get("predsednik-2022"),
      get("predsednik-2002-decembar"),
    ),
  );
});
