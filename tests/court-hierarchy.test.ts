import assert from "node:assert/strict";
import { test } from "node:test";
import { getCourtDirectory } from "../src/lib/court-directory";
import { getCourtHierarchy } from "../src/lib/court-hierarchy";
import { searchCourtMap } from "../src/lib/court-hierarchy-search";
import { articleHeadings } from "../src/lib/document-navigation";
import { getLawDocument, getRegistry } from "../src/lib/registry";
import { lawPath } from "../src/lib/registry-types";

const date = "2026-11-28";
const { entries, connections, sources } = getCourtHierarchy(date);
const index = new Map(entries.map((entry) => [entry.id, entry]));

test("every directory court and department occurs once, with the retained courts and separate Constitutional Court", () => {
  const listed = getCourtDirectory(date).groups.flatMap((group) => [
    ...group.courts.map((entry) => entry.name),
    ...(group.departments ?? []).map(
      (entry) => `${entry.name} · ${group.title}`,
    ),
  ]);
  assert.deepEqual(
    entries
      .filter(
        (entry) => !entry.transitionalNote && entry.level !== "constitutional",
      )
      .map((entry) => entry.name)
      .sort(),
    listed.sort(),
  );
  assert.deepEqual(
    entries
      .filter((entry) => entry.transitionalNote)
      .map((entry) => entry.level)
      .sort(),
    ["basic", "higher", "misdemeanor"],
  );
  assert.equal(
    entries.filter((entry) => entry.level === "department").length,
    6,
  );
  assert.equal(entries.length, 169);
  assert.equal(index.size, entries.length);
  assert.equal(index.get("ustavni-sud")?.parentId, null);
  assert.ok(
    !connections.some(
      (edge) =>
        edge.childId === "ustavni-sud" || edge.parentId === "ustavni-sud",
    ),
  );
});

test("every court connects to the Supreme Court; each basic court has both legally defined superiors", () => {
  const pairs = new Set<string>();
  for (const edge of connections) {
    assert.ok(index.has(edge.parentId) && index.has(edge.childId));
    const pair = [edge.parentId, edge.childId, edge.kind].join("/");
    assert.ok(!pairs.has(pair), pair);
    pairs.add(pair);
  }
  for (const entry of entries.filter((e) => e.level !== "constitutional")) {
    const path = new Set<string>();
    let node = entry;
    while (node.parentId) {
      assert.ok(!path.has(node.id));
      assert.ok(
        connections.some(
          (edge) => edge.childId === node.id && edge.parentId === node.parentId,
        ),
      );
      path.add(node.id);
      node = index.get(node.parentId)!;
    }
    assert.equal(node.id, "vrhovni-sud");
    if (entry.level === "basic") {
      const higher = index.get(entry.parentId!)!;
      assert.equal(higher.level, "higher");
      assert.ok(pairs.has(`${higher.id}/${entry.id}/conditional`), entry.name);
      assert.ok(
        pairs.has(`${higher.parentId}/${entry.id}/appellate`),
        entry.name,
      );
    }
  }
  for (const pair of [
    "privredni-apelacioni-sud/privredni-sud-u-nisu/higher",
    "prekrsajni-apelacioni-sud/prekrsajni-sud-u-nisu/higher",
    "upravni-sud/odeljenje-u-nisu-upravni-sud/department",
    "odeljenje-u-nisu-upravni-sud/visi-sud-u-pirotu/territory",
    "odeljenje-u-nisu-prekrsajni-apelacioni-sud/prekrsajni-sud-u-kosovskoj-mitrovici/territory",
    "osnovni-sud-u-leskovcu/osnovni-sud-u-kosovskoj-mitrovici/transfer",
    "visi-sud-u-leskovcu/visi-sud-u-kosovskoj-mitrovici/transfer",
    "prekrsajni-sud-u-prokuplju/prekrsajni-sud-u-kosovskoj-mitrovici/transfer",
  ])
    assert.ok(pairs.has(pair), pair);
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(Object.groupBy(connections, (e) => e.kind)).map(
        ([key, es]) => [key, es!.length],
      ),
    ),
    {
      higher: 94,
      conditional: 67,
      appellate: 67,
      department: 6,
      territory: 55,
      transfer: 3,
    },
  );
});

test("the fourth basic court and both its connections start on the statutory date", () => {
  const before = getCourtHierarchy("2027-02-28");
  const after = getCourtHierarchy("2027-03-01");
  const id = "cetvrti-osnovni-sud-u-beogradu";
  assert.ok(before.transition);
  assert.equal(after.transition, undefined);
  assert.ok(!before.entries.some((e) => e.id === id));
  assert.equal(after.entries.length, before.entries.length + 1);
  assert.deepEqual(
    after.connections
      .filter((e) => e.childId === id)
      .map((e) => e.parentId)
      .sort(),
    ["apelacioni-sud-u-beogradu", "visi-sud-u-beogradu"],
  );
  assert.match(after.entries.find((e) => e.id === id)!.area, /Земун и Сурчин/u);
});

test("search accepts both scripts, plain Latin, municipalities and individual departments", () => {
  const ids = (query: string) =>
    searchCourtMap(entries, query).map((entry) => entry.id);
  assert.deepEqual(ids("Основни Чачак"), ids("Osnovni Čačak"));
  assert.deepEqual(ids("Osnovni Čačak"), ids("osnovni cacak"));
  assert.ok(ids("osnovni cacak").includes("osnovni-sud-u-cacku"));
  assert.ok(ids("zemun").includes("treci-osnovni-sud-u-beogradu"));
  assert.ok(
    ids("odeljenje nis upravni").includes("odeljenje-u-nisu-upravni-sud"),
  );
  assert.deepEqual(ids("непостојећи"), []);
});

test("every local legal source and article anchor on the court map resolves", () => {
  const records = new Map(getRegistry().records.map((r) => [lawPath(r), r]));
  const anchors = new Map<string, Set<string>>();
  const links = new Set(
    [...sources, ...entries.flatMap((e) => e.sources)].map((s) => s.href),
  );
  for (const link of links) {
    if (!link.startsWith("/")) continue;
    const [base, fragment] = link.split("#");
    const record = records.get(base);
    assert.ok(record, link);
    if (!anchors.has(base))
      anchors.set(
        base,
        new Set(
          articleHeadings(getLawDocument(record.id)!.markdown).map((h) => h.id),
        ),
      );
    assert.ok(anchors.get(base)!.has(fragment), link);
  }
});
