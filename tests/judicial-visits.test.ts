import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { test } from "node:test";
import photos from "../content/judicial-building-photos.json";
import photoLinks from "../content/judicial-building-photo-links.json";
import { getCourtHierarchy } from "../src/lib/court-hierarchy";
import { getProsecutionHierarchy } from "../src/lib/prosecution-hierarchy";
import { officeMapsUrl } from "../src/lib/judicial-place";

const date = "2026-11-29";
const offices = [
  ...getCourtHierarchy(date).entries,
  ...getProsecutionHierarchy(date).offices,
];

test("each current visiting address has a separate map query and a sourced phone and email", () => {
  for (const office of offices) {
    if (office.transitionalNote && !office.contact) continue;
    const contact = office.contact;
    assert.ok(
      contact?.addresses.length && contact.phone && contact.email,
      office.name,
    );
    assert.match(contact.source, /^https:\/\//);
    const links = contact.addresses.map(
      (addr) => new URL(officeMapsUrl(office.name, addr, office.seat)),
    );
    assert.equal(new Set(links.map(String)).size, links.length);
    for (const link of links) {
      assert.equal(link.origin, "https://www.google.com");
      assert.equal(link.searchParams.get("api"), "1");
      assert.match(link.searchParams.get("query")!, /Србија$/u);
    }
  }
});

test("the Kladovo branch links to its own city instead of the court seat", () => {
  const court = offices.find(
    (office) => office.id === "osnovni-sud-u-negotinu",
  )!;
  const address = court.contact!.addresses.find((value) =>
    value.includes("Кладово"),
  )!;
  const query = new URL(
    officeMapsUrl(court.name, address, court.seat),
  ).searchParams.get("query");
  assert.equal(query, "22. септембра 26, 19320 Кладово, Србија");
});

test("building photos have credits or an official original and map to known institutions", () => {
  const byId = new Map(offices.map((office) => [office.id, office]));
  const pictured = new Set<string>();
  for (const photo of photos) {
    assert.ok(statSync("public" + photo.src).size > 0);
    assert.ok(
      photo.author &&
        photo.caption &&
        photo.license &&
        photo.width &&
        photo.height,
    );
    assert.equal(new URL(photo.source).protocol, "https:");
    assert.equal(new URL(photo.licenseUrl).protocol, "https:");
  }
  for (const {
    source,
    sourcePage,
    credit,
    preview,
    width,
    height,
  } of photoLinks) {
    const url = new URL(source);
    assert.equal(url.protocol, "https:");
    assert.ok(Number.isInteger(width) && width > 0);
    assert.ok(Number.isInteger(height) && height > 0);
    const judiciaryHost =
      /(?:\.(?:sud|jt|ojt|vjt|apjt)\.rs|^www\.tuzilastvorz\.org\.rs)$/.test(
        url.hostname,
      );
    if (!judiciaryHost || sourcePage || credit) {
      assert.ok(sourcePage && credit, source);
      assert.equal(new URL(sourcePage).protocol, "https:");
    }
    if (preview) assert.equal(new URL(preview).origin, url.origin);
  }
  for (const photo of [...photos, ...photoLinks]) {
    assert.ok(photo.offices.length);
    for (const id of photo.offices) {
      assert.ok(byId.get(id)?.contact, id);
      assert.ok(!pictured.has(id), id);
      pictured.add(id);
    }
  }
});
