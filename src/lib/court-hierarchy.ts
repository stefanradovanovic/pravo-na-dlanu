import { constitutionalCourtContact } from "./judicial-office-contacts";
import { constitutionalCourtMap } from "./constitutional-court-map";
import {
  getCourtDirectory,
  type CourtGroup,
  type CourtKind,
} from "./court-directory";
import type {
  HierarchyConnection,
  HierarchyEntry,
} from "./institution-hierarchy";
import type { InstitutionSource } from "./institution-map";
import {
  basicCourtReferences,
  courtAreaReference,
  courtSeatReferences,
  getJudicialNetwork,
} from "./judicial-network";
import { lawPath, lawSlug } from "./registry-types";

type DirectoryCourt = CourtGroup["courts"][number];
export type CourtMapEntry = HierarchyEntry &
  DirectoryCourt & {
    level: CourtKind | "department" | "constitutional";
  };

const positionSource = {
  title: "Закон о уређењу судова, члан 18.",
  href: "/propisi/zakon-o-uredjenju-sudova#clan-18",
};

export function getCourtHierarchy(asOf?: string) {
  const directory = getCourtDirectory(asOf);
  const network = getJudicialNetwork();
  const retained = getJudicialNetwork("afe0b5e6-9319-4085-8f30-0b2912f44569");
  const entries: CourtMapEntry[] = [];
  const connections: HierarchyConnection[] = [];
  const byLevel = new Map<string, Map<string, CourtMapEntry>>();
  const departments: { node: CourtMapEntry; owner: CourtKind }[] = [];
  const groupFor = (kind: CourtKind) => {
    const group = directory.groups.find((item) => item.kind === kind);
    if (!group) throw new Error(`Missing court directory group: ${kind}`);
    return group;
  };
  function add(court: DirectoryCourt, group: CourtGroup, department = false) {
    const name = department ? `${court.name} · ${group.title}` : court.name;
    const node: CourtMapEntry = {
      ...court,
      id: lawSlug(name),
      name,
      parentId: null,
      level: department ? "department" : group.kind,
      role: department
        ? `Одељење овог суда обавља судске послове изван његовог седишта. ${group.responsibility}`
        : group.responsibility,
      sources: [...group.sources, positionSource],
    };
    entries.push(node);
    if (department) {
      departments.push({ node, owner: group.kind });
    } else {
      const index = byLevel.get(group.kind) ?? new Map<string, CourtMapEntry>();
      const key =
        group.kind === "basic" ? courtAreaReference(name) : court.seat;
      if (index.has(key)) throw new Error(`Duplicate court: ${name}`);
      index.set(key, node);
      byLevel.set(group.kind, index);
    }
    return node;
  }
  function court(kind: CourtKind, key = "Београд") {
    const entry = byLevel.get(kind)?.get(key);
    if (!entry) throw new Error(`Unresolved court: ${kind} / ${key}`);
    return entry;
  }
  function connect(
    parent: CourtMapEntry,
    child: CourtMapEntry,
    kind: HierarchyConnection["kind"],
  ) {
    connections.push({ parentId: parent.id, childId: child.id, kind });
    if (kind === "higher" || kind === "conditional" || kind === "department") {
      if (child.parentId)
        throw new Error(`Duplicate structural parent for ${child.name}`);
      child.parentId = parent.id;
    }
  }
  for (const group of directory.groups) {
    for (const entry of group.courts) add(entry, group);
    for (const department of group.departments ?? [])
      add(department, group, true);
  }

  const mitrovica = "Косовска Митровица";
  const province = "Косово и Метохија";
  const transitional = { misdemeanor: 2, basic: 3, higher: 4 } as const;
  for (const kind of ["misdemeanor", "basic", "higher"] as const) {
    const article = transitional[kind];
    const retainedCourt = retained
      .roster(article)
      .find(({ seat }) => seat === mitrovica);
    if (!retainedCourt)
      throw new Error(`Missing retained court in article ${article}`);
    const node = add(
      { ...retainedCourt, places: [mitrovica, province] },
      groupFor(kind),
    );
    const destination =
      kind === "basic"
        ? court("basic", "Основног суда у Лесковцу")
        : court(kind, kind === "misdemeanor" ? "Прокупље" : "Лесковац");
    node.transitionalNote = `Суд је задржан по прелазној одредби члана 17. Надлежност привремено врши ${destination.name}.`;
    const retainedSource = {
      title: `Закон о седиштима и подручјима из 2008. године, члан ${article}.`,
      href: `${lawPath(retained.record)}#clan-${article}`,
    };
    const transferSource =
      kind === "misdemeanor"
        ? directory.transferSources.misdemeanor
        : directory.transferSources.general;
    node.sources = [
      positionSource,
      groupFor(kind).sources[0],
      network.source(17),
      retainedSource,
      transferSource,
    ];
    destination.sources.push(transferSource);
    connect(destination, node, "transfer");
  }

  const supreme = court("supreme");
  for (const appeal of byLevel.get("appeal")!.values()) {
    connect(supreme, appeal, "higher");
    const seats = courtSeatReferences(appeal.area);
    if (appeal.seat === "Ниш") seats.push(mitrovica);
    for (const seat of seats) {
      const higher = court("higher", seat);
      connect(appeal, higher, "higher");
      for (const reference of basicCourtReferences(higher.area)) {
        const basic = court("basic", reference);
        connect(higher, basic, "conditional");
        connect(appeal, basic, "appellate");
      }
    }
  }
  for (const kind of [
    "commercialAppeal",
    "misdemeanorAppeal",
    "administrative",
  ] as const) {
    connect(supreme, court(kind), "higher");
  }
  for (const [kind, superior] of [
    ["commercial", "commercialAppeal"],
    ["misdemeanor", "misdemeanorAppeal"],
  ] as const) {
    for (const entry of byLevel.get(kind)!.values())
      connect(court(superior), entry, "higher");
  }
  for (const { node, owner } of departments) {
    connect(court(owner), node, "department");
    const coverageLevel = owner === "administrative" ? "higher" : "misdemeanor";
    const seats = courtSeatReferences(node.area);
    if (node.seat === "Ниш") seats.push(mitrovica);
    for (const seat of seats)
      connect(node, court(coverageLevel, seat), "territory");
  }
  for (const node of [
    court("commercial", "Ниш"),
    court("appeal", "Ниш"),
    ...departments
      .filter(({ node }) => node.seat === "Ниш")
      .map(({ node }) => node),
  ]) {
    node.area +=
      ". По члану 17. законска надлежност обухвата и територију АП Косово и Метохија.";
    node.places = [...(node.places ?? []), province, mitrovica];
    node.sources.push(network.source(17));
  }
  for (const entry of entries) {
    if (entry !== supreme && !entry.parentId)
      throw new Error(`Disconnected court: ${entry.name}`);
    if (entry.level === "basic")
      entry.sources.push(
        groupFor("higher").sources[0],
        groupFor("appeal").sources[0],
        {
          title: "Закон о парничном поступку, члан 469.",
          href: "/propisi/zakon-o-parnicnom-postupku#clan-469",
        },
      );
  }
  const constitutional = constitutionalCourtMap.nodes[0];
  entries.push({
    id: "ustavni-sud",
    contact: constitutionalCourtContact,
    name: constitutional.name,
    level: "constitutional",
    parentId: null,
    role: constitutional.summary,
    seat: "Београд",
    places: null,
    area: "Република Србија · самосталан уставни орган изван мреже судова опште и посебне надлежности.",
    sources: constitutional.sources,
  });
  const sources: InstitutionSource[] = [
    positionSource,
    ...[2, 3, 4, 5, 6, 7, 8, 12, 17].map((article) => network.source(article)),
    {
      title: "Закон о седиштима и подручјима у ПИС-у",
      href: network.record.sourceUrl,
    },
    {
      title: "Задржане одредбе закона из 2008. године у ПИС-у",
      href: retained.record.sourceUrl,
    },
  ];
  return {
    entries,
    connections,
    sources,
    sourceDate: directory.sourceDate,
    transition: directory.transition,
  };
}
