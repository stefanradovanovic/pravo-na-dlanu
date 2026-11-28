import assert from "node:assert/strict";
import { test } from "node:test";
import { getCourtDirectory } from "../src/lib/court-directory";
import { articleHeadings } from "../src/lib/document-navigation";
import { getProsecutionDirectory } from "../src/lib/prosecution-directory";
import { getProsecutionHierarchy } from "../src/lib/prosecution-hierarchy";
import { searchProsecutionOffices } from "../src/lib/prosecution-hierarchy-search";
import { getLawDocument, getRegistry } from "../src/lib/registry";
import { lawPath } from "../src/lib/registry-types";

const snapshot = "2026-11-28";

test("the hierarchy covers the statutory prosecution offices and connects them to the right levels", () => {
  const { offices } = getProsecutionHierarchy(snapshot);
  const index = new Map(offices.map((office) => [office.id, office]));
  const directChildren = (id: string) =>
    offices.filter(({ parentId }) => parentId === id);
  const regularDirectory = getProsecutionDirectory(getCourtDirectory(snapshot));

  assert.deepEqual(
    ["supreme", "appeal", "higher", "basic", "special"].map(
      (level) => offices.filter((office) => office.level === level).length,
    ),
    [1, 4, 26, 59, 2],
  );
  assert.equal(index.size, 92);
  assert.deepEqual(
    offices
      .filter(
        ({ level, transitionalNote }) =>
          level !== "supreme" && level !== "special" && !transitionalNote,
      )
      .map(({ name }) => name)
      .sort(),
    regularDirectory.groups
      .flatMap((group) => group.offices.map(({ name }) => name))
      .sort(),
  );

  assert.equal(index.get("vrhovno")?.parentId, null);
  for (const office of offices) {
    assert.match(office.id, /^[a-z]+(?:-[a-z]+)*$/u);
    assert.ok(
      office.name && office.label && office.seat && office.role,
      office.id,
    );
    assert.ok(office.sources.length, office.id);
    if (office.level === "supreme") continue;
    assert.ok(office.parentId, office.id);
    const expectedParent = {
      appeal: "supreme",
      higher: "appeal",
      basic: "higher",
      special: "supreme",
    }[office.level];
    assert.equal(
      index.get(office.parentId)?.level,
      expectedParent,
      office.name,
    );
  }

  const branches = directChildren("vrhovno").filter(
    ({ level }) => level === "appeal",
  );
  assert.deepEqual(
    branches.map(({ id }) => id),
    [
      "apelaciono-beograd",
      "apelaciono-kragujevac",
      "apelaciono-nis",
      "apelaciono-novi-sad",
    ],
  );
  assert.deepEqual(
    branches.map(({ id }) => directChildren(id).length),
    [4, 8, 8, 6],
  );
  assert.deepEqual(
    branches.map(
      ({ id }) =>
        directChildren(id).flatMap((office) => directChildren(office.id))
          .length,
    ),
    [13, 19, 13, 14],
  );
  assert.equal(index.get("osnovno-vladicin-han")?.parentId, "vise-vranje");
  assert.equal(index.get("osnovno-kikinda")?.parentId, "vise-zrenjanin");
  assert.equal(index.get("osnovno-trstenik")?.parentId, "vise-krusevac");
});

test("the two Kosovo Mitrovica offices are included under Niš on the transitional statutory basis", () => {
  const { offices } = getProsecutionHierarchy(snapshot);
  const marked = offices.filter(({ transitionalNote }) => transitionalNote);

  assert.deepEqual(
    marked.map(({ id, parentId }) => [id, parentId]),
    [
      ["vise-kosovska-mitrovica", "apelaciono-nis"],
      ["osnovno-kosovska-mitrovica", "vise-kosovska-mitrovica"],
    ],
  );
  for (const office of marked) {
    assert.match(office.transitionalNote ?? "", /члана 17\..*посебна провера/u);
    assert.ok(office.sources.some(({ href }) => href.endsWith("#clan-17")));
    assert.ok(office.sources.some(({ title }) => title.includes("2008.")));
  }
});

test("the fourth Belgrade office joins the hierarchy on the statutory date", () => {
  const before = getProsecutionHierarchy("2027-02-28");
  const after = getProsecutionHierarchy("2027-03-01");
  const fourthId = "osnovno-beograd-cetvrto";
  const thirdId = "osnovno-beograd-trece";

  assert.equal(before.transition?.effectiveDate, "2027-03-01");
  assert.equal(after.transition, undefined);
  assert.ok(!before.offices.some(({ id }) => id === fourthId));
  assert.equal(after.offices.length, 93);
  assert.equal(
    after.offices.find(({ id }) => id === fourthId)?.parentId,
    "vise-beograd",
  );
  assert.match(
    after.offices.find(({ id }) => id === fourthId)?.role ?? "",
    /Земун и Сурчин/u,
  );
  assert.match(
    before.offices.find(({ id }) => id === thirdId)?.role ?? "",
    /Земун, Нови Београд и Сурчин/u,
  );
  assert.match(
    after.offices.find(({ id }) => id === thirdId)?.role ?? "",
    /Покрива Нови Београд\./u,
  );
});

test("office descriptions identify special jurisdictions and internal departments", () => {
  const { offices } = getProsecutionHierarchy(snapshot);
  const index = new Map(offices.map((office) => [office.id, office]));

  assert.match(
    index.get("organizovani-kriminal")?.role ?? "",
    /организованог криминала, тероризма/u,
  );
  assert.match(
    index.get("ratni-zlocini")?.role ?? "",
    /ратних злочина.*човечности/u,
  );
  assert.deepEqual(
    offices
      .filter(({ role }) => role.includes("предметима корупције"))
      .map(({ id }) => id),
    ["vise-beograd", "vise-kraljevo", "vise-nis", "vise-novi-sad"],
  );
  assert.match(
    index.get("vise-beograd")?.role ?? "",
    /високотехнолошког криминала.*целу Србију/u,
  );
  assert.match(index.get("osnovno-cacak")?.role ?? "", /одељење у Ивањици/u);
});

test("office lookup accepts Cyrillic, Latin, diacritic-free queries and acronyms", () => {
  const { offices } = getProsecutionHierarchy(snapshot);
  const ids = (query: string) =>
    searchProsecutionOffices(offices, query).map(({ id }) => id);

  for (const query of ["ОЈТ Чачак", "OJT Čačak", "Ojt Cacak"]) {
    assert.deepEqual(ids(query), ["osnovno-cacak"]);
  }
  for (const query of [
    "Аранђеловац",
    "Aranđelovac",
    "Arandjelovac",
    "Arandelovac",
  ]) {
    assert.deepEqual(ids(query), ["osnovno-arandjelovac"]);
  }
  assert.deepEqual(ids("Trece OJT Beograd"), ["osnovno-beograd-trece"]);
  assert.deepEqual(ids("JTOK"), ["organizovani-kriminal"]);
  assert.deepEqual(ids("ЈТРЗ"), ["ratni-zlocini"]);
  assert.deepEqual(ids("   "), []);
  assert.deepEqual(ids("xyz"), []);
});

test("prosecution hierarchy links resolve to corpus articles or official PIS records", () => {
  const { offices, sources, transition } = getProsecutionHierarchy(snapshot);
  assert.ok(transition);
  const hrefs = new Set([
    ...sources.map(({ href }) => href),
    ...offices.flatMap((office) => office.sources.map(({ href }) => href)),
    transition.source.href,
  ]);
  const records = getRegistry().records;

  for (const href of hrefs) {
    if (href.startsWith("https://")) {
      assert.ok(
        records.some(({ sourceUrl }) => sourceUrl === href),
        href,
      );
      assert.match(
        new URL(href).hostname,
        /(?:^|\.)pravno-informacioni-sistem\.rs$/u,
      );
      continue;
    }
    const [path, article] = href.split("#");
    const record = records.find((law) => lawPath(law) === path);
    assert.ok(record, href);
    const text = getLawDocument(record.id);
    assert.ok(text, href);
    assert.ok(
      articleHeadings(text.markdown).some(({ id }) => id === article),
      href,
    );
  }
});
