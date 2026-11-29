import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import profiles from "../content/local-government-profiles.json";
import type { LocalGovernmentProfile } from "../src/lib/local-government-profiles";
import { getLocalGovernmentPlaces } from "../src/lib/local-government-places";
import {
  buildPlaceHierarchy,
  searchPlaceHierarchy,
} from "../src/lib/place-hierarchy";
import { getRegistry } from "../src/lib/registry";
import { lawPath } from "../src/lib/registry-types";

test("local profiles match the statutory roster and cite their photographs and leadership data", () => {
  const places = getLocalGovernmentPlaces();
  const byPlace: Record<string, LocalGovernmentProfile> = profiles;
  assert.deepEqual(
    new Set(Object.keys(byPlace)),
    new Set(places.map((place) => place.name)),
  );
  for (const { name } of places) {
    const { photo, leader } = byPlace[name];
    assert.ok(photo, name);
    for (const image of [photo, leader?.portrait]) {
      if (!image) continue;
      assert.ok(
        image.credit && image.caption && image.width > 0 && image.height > 0,
        name,
      );
      assert.match(image.source, /^https?:\/\//);
      if (image.preview.startsWith("/")) {
        assert.ok(existsSync("public" + image.preview), image.preview);
      } else {
        assert.match(image.preview, /^https:\/\//);
      }
    }
    if (leader) {
      assert.match(leader.source, /^https?:\/\//);
      assert.ok(leader.portrait, name);
      assert.notEqual(Boolean(leader.party), Boolean(leader.civicGroup), name);
      const affiliation = leader.party ?? leader.civicGroup;
      assert.ok(affiliation?.name, name);
      assert.match(affiliation.source, /^https?:\/\//);
    }
  }
});

test("the statutory place roster counts cities once and routes only Vojvodina places to its assembly", () => {
  const places = getLocalGovernmentPlaces();
  assert.equal(places.length, 174);
  assert.equal(places.filter(({ city }) => city).length, 29);
  assert.equal(places.find((p) => p.name === "Бор")?.city, true);
  const local = buildPlaceHierarchy(places, "local");
  assert.equal(local.entries.length, 174 * 4);
  assert.equal(local.connections.length, 174 * 3);
  assert.ok(local.entries.every((e) => !e.level.startsWith("provincial-")));
  const { entries, connections } = buildPlaceHierarchy(places, "provincial");
  assert.equal(entries.length, 47);
  assert.equal(connections.length, 46);
  const ids = new Set(entries.map((e) => e.id));
  assert.equal(ids.size, entries.length);
  const provincial = connections.filter(
    (e) => e.childId === "skupstina-ap-vojvodine",
  );
  assert.equal(provincial.length, 45);
  assert.ok(provincial.some((e) => e.parentId === "backa-palanka"));
  assert.ok(!provincial.some((e) => e.parentId === "nis"));
  assert.ok(
    connections.every((e) => ids.has(e.parentId) && ids.has(e.childId)),
  );
  const paths = new Set(getRegistry().records.map(lawPath));
  for (const { sources } of [...local.entries, ...entries])
    for (const source of sources) {
      if (source.href.startsWith("/"))
        assert.ok(paths.has(source.href.split("#")[0]), source.href);
    }
  for (const query of ["Бачка Паланка", "Bačka Palanka", "backa palanka"]) {
    assert.equal(searchPlaceHierarchy(entries, query)[0].id, "backa-palanka");
  }
});
