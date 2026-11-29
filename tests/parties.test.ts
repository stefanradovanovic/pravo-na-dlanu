import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import presidents from "../content/parties/presidents.json";
import register from "../content/parties/register.json";
import leadership from "../content/parties/leadership.json";
import { historicalParties } from "../content/parties/history";
import { electionPortraits } from "../content/elections/portraits";
import history from "../content/elections/history.json";

test("published party rosters match distinct registered parties and name their source", () => {
  assert.equal(
    new Set(register.parties.map((p) => p.name)).size,
    register.parties.length,
  );
  for (const [short, profile] of Object.entries(leadership)) {
    assert.equal(
      register.parties.filter((p) => p.short === short).length,
      1,
      short,
    );
    assert.ok(profile.scope && profile.members.length > 0);
    assert.equal(new URL(profile.source).protocol, "https:");
    const names = profile.members.map(([name]) => name);
    assert.equal(new Set(names).size, names.length, short);
  }
});

test("historical profiles link to existing election records and credited local portraits", () => {
  for (const party of historicalParties) {
    assert.ok(history.some((election) => election.id === party.election));
    const portrait = electionPortraits[party.portrait];
    assert.ok(portrait.credit && portrait.license && portrait.sourceUrl);
    assert.ok(existsSync("public" + portrait.src));
  }
});

test("each named party president has a credited local portrait and a source for the office", () => {
  const offices = new Map(Object.entries(presidents));
  for (const [partyName, office] of offices) {
    assert.ok(
      register.parties.some((party) => party.name === partyName),
      partyName,
    );
    assert.equal(new URL(office.source).protocol, "https:");
    assert.ok(office.role && office.people.length);
    for (const person of office.people) {
      assert.ok(person.name && person.credit && person.source);
      assert.ok(existsSync("public" + person.src), person.src);
    }
  }
  for (const party of register.parties.filter((p) => p.short in leadership)) {
    assert.ok(offices.has(party.name), party.name);
  }
});
