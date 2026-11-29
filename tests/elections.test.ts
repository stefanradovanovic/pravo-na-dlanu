import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { electionEras } from "../content/elections/archive";
import {
  electionPortraits,
  portraitsByElection,
} from "../content/elections/portraits";
import {
  canCompareElections,
  matchesElection,
  turnout,
  voteShare,
} from "../src/lib/elections";
import { electionKinds, electionLevels } from "../src/lib/elections-types";

const elections = electionEras.flatMap(({ elections }) => elections);

function record(id: string) {
  const election = elections.find((entry) => entry.id === id);
  assert.ok(election, id);
  return election;
}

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

test("orders same-year elections by their first voting day across levels", () => {
  const in2004 = elections
    .filter(({ year }) => year === 2004)
    .map(({ id }) => id);
  assert.ok(
    in2004.indexOf("vojvodina-2004") < in2004.indexOf("predsednik-2004"),
  );
  assert.ok(
    in2004.indexOf("predsednik-2004") < in2004.indexOf("skupstina-scg-2004"),
  );
  const in1992 = elections
    .filter(({ year }) => year === 1992)
    .map(({ id }) => id);
  assert.ok(
    in1992.indexOf("srj-vece-gradjana-decembar-1992") <
      in1992.indexOf("lokalni-1992-maj"),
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
  for (const query of [
    "Перка Виторовић",
    "Perka Vitorović",
    "Perka Vitorovic",
  ]) {
    assert.ok(
      matchesElection(record("sfrj-i-srbija-1963"), query, "all"),
      query,
    );
  }
  assert.ok(
    matchesElection(
      record("predsednik-2012"),
      "2012 Danica Grujicic",
      "president",
    ),
  );
});

test("vote shares use the declared electorate and preserve the reporting precision", () => {
  const election = record("beograd-2022");
  assert.equal(turnout(election)?.toFixed(2), "57.85");
  assert.equal(voteShare(election, election.results![0])?.toFixed(2), "38.02");
  const federal = record("srj-vece-gradjana-2000");
  assert.equal(federal.shareBasis, "validBallots");
  assert.equal(
    voteShare(federal, federal.results![0]),
    (federal.results![0].votes! / federal.participation!.validBallots!) * 100,
  );
  const mayor = record("beograd-gradonacelnik-2004");
  assert.equal(voteShare(mayor, mayor.results![0]), 50.19);
  const kingdom = record("kraljevina-srbija-1903");
  assert.equal(voteShare(kingdom, kingdom.results![0]), undefined);
  assert.equal(
    turnout({ participation: { registered: 1000, ballotsCast: 520 } }),
    undefined,
  );
});

test("republican runoffs retain both rounds and vote counts from the corresponding ballot", () => {
  const rounds = elections.filter(
    (entry) => entry.level === "republic" && entry.firstRound,
  );
  assert.equal(rounds.length, 6);
  assert.ok(
    rounds.every(
      (entry) =>
        entry.resultScope === "Други круг" && entry.results?.length === 2,
    ),
  );
  const election = record("predsednik-2012");
  const first = election.firstRound!;
  assert.equal(first.results.length, 12);
  assert.equal(first.results[0].name, "Борис Тадић");
  assert.equal(election.results![0].name, "Томислав Николић");
  assert.equal(first.participation?.ballotsCast, 3908652);
  assert.equal(election.participation?.ballotsCast, 3132679);
});

test("complete seat distributions match the size of the body or the part elected", () => {
  for (const election of elections) {
    if (
      !election.totalSeats ||
      !election.resultCoverage ||
      !election.results?.every((row) => row.seats !== undefined)
    )
      continue;
    assert.equal(
      election.results.reduce((sum, row) => sum + row.seats!, 0),
      election.totalSeats,
      election.id,
    );
  }
  for (const year of [2004, 2008, 2012]) {
    const mixed = record(`vojvodina-${year}`);
    assert.equal(mixed.totalSeats, 60);
    const districts = mixed.composition;
    assert.ok(districts, mixed.id);
    assert.equal(districts.total, 60);
    assert.equal(
      districts.groups.reduce((sum, group) => sum + group.count, 0),
      60,
      mixed.id,
    );
  }
  assert.equal(record("vojvodina-2023").totalSeats, 120);
  assert.equal(record("beograd-2024").totalSeats, 110);
  for (const id of ["vojvodina-2023", "beograd-2022", "skupstina-2026"]) {
    const election = record(id);
    assert.equal(
      election.results!.reduce((sum, row) => sum + row.votes!, 0),
      election.participation?.validBallots,
      id,
    );
  }
});

test("portraits in every period have a local WebP, original, credit, license and electoral role", () => {
  for (const era of electionEras)
    assert.ok(
      era.elections.some(({ portraits }) => portraits?.length),
      era.id,
    );
  const referenced = new Set<string>();
  for (const [id, assignments] of Object.entries(portraitsByElection)) {
    const election = record(id);
    for (const { portrait, role } of assignments) {
      const image = electionPortraits[portrait];
      assert.ok(role && image?.credit && image.license, portrait);
      assert.ok(
        election.portraits?.some(
          (person) => person.src === image.src && person.role === role,
        ),
      );
      assert.equal(new URL(image.sourceUrl).protocol, "https:");
      if (image.license.startsWith("CC "))
        assert.equal(
          new URL(image.licenseUrl!).hostname,
          "creativecommons.org",
        );
      if (referenced.has(portrait)) continue;
      assert.match(image.src, /^\/izbori\/portreti\/[a-z0-9-]+\.webp$/);
      const file = readFileSync(
        new URL(`../public${image.src}`, import.meta.url),
      );
      assert.equal(file.toString("ascii", 8, 12), "WEBP", portrait);
      referenced.add(portrait);
    }
  }
  assert.deepEqual(
    [...referenced].sort(),
    Object.keys(electionPortraits).sort(),
  );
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
