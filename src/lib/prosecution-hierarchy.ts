import type { InstitutionContact } from "./institution-directory";
import { prosecutionContacts } from "./prosecution-directory";
import { supremeProsecutionContact } from "./judicial-office-contacts";
import type { InstitutionSource } from "./institution-map";
import {
  basicCourtReferences,
  belgradeNetworkStart,
  courtSeatReferences,
  getJudicialNetwork,
  judicialNetworkDate,
  prosecutionCourtReferences,
} from "./judicial-network";
import { getRegistry } from "./registry";
import { lawPath, lawSlug, type RegistryRecord } from "./registry-types";

export type ProsecutionOfficeLevel =
  "supreme" | "appeal" | "higher" | "basic" | "special";

export type ProsecutionHierarchyOffice = {
  id: string;
  name: string;
  label: string;
  contact?: InstitutionContact;
  seat: string;
  role: string;
  parentId: string | null;
  level: ProsecutionOfficeLevel;
  transitionalNote?: string;
  sources: InstitutionSource[];
};

export type ProsecutionHierarchyData = {
  offices: ProsecutionHierarchyOffice[];
  sources: InstitutionSource[];
  sourceDate: string;
  transition?: {
    effectiveDate: string;
    source: InstitutionSource;
  };
};

type TerritorialLevel = "appeal" | "higher" | "basic";

const prosecutionLawId = "071c4ce9-57bd-41f9-b2a2-6713b9a80b8f";
const organizedCrimeLawId = "bd0deeeb-c2a9-4fc4-adf1-1c46da8e3e41";
const highTechCrimeLawId = "1866af60-d605-404e-b4cf-ef283467f490";
const warCrimesLawId = "9b40ddf6-7b47-49d1-a4e8-92c9fd640ee1";
const retainedNetworkLawId = "afe0b5e6-9319-4085-8f30-0b2912f44569";
const supremeId = "vrhovno";
const thirdBelgradeOffice = "Треће основно јавно тужилаштво у Београду";
const fourthBelgradeOffice = "Четврто основно јавно тужилаштво у Београду";
const anticorruptionSeats = new Set(["Београд", "Краљево", "Ниш", "Нови Сад"]);
const kosovoMitrovica = "Косовска Митровица";
const kosovoNote =
  "Ово тужилаштво је приказано према прелазној одредби члана 17. Закона о седиштима и подручјима судова и јавних тужилаштава. За податке о поступању у конкретном предмету потребна је посебна провера.";
const seatOrder = new Intl.Collator("sr-Cyrl-RS");

const territorialLevels = {
  appeal: {
    prefix: "apelaciono",
    role: "Поступа пред апелационим судом, на пример кад тај суд разматра жалбу у кривичном предмету. Прати и усмерава рад виших и основних тужилаштава на свом подручју.",
    rosterArticle: 11,
    roleArticle: 32,
  },
  higher: {
    prefix: "vise",
    role: "Поступа пред вишим судом, на пример у предметима за тежа кривична дела. Прати и усмерава рад основних тужилаштава на свом подручју.",
    rosterArticle: 10,
    roleArticle: 34,
  },
  basic: {
    prefix: "osnovno",
    role: "Води кривично гоњење у предметима из своје надлежности и заступа оптужбу пред основним судом.",
    rosterArticle: 9,
    roleArticle: 35,
  },
} satisfies Record<
  TerritorialLevel,
  { prefix: string; role: string; rosterArticle: number; roleArticle: number }
>;

function territorialId(level: TerritorialLevel, seat: string, ordinal = "") {
  return lawSlug([territorialLevels[level].prefix, seat, ordinal].join(" "));
}

function requiredRecord(id: string) {
  const record = getRegistry().records.find((law) => law.id === id);
  if (!record) throw new Error(`Missing prosecution source: ${id}`);
  return record;
}

function articleSource(
  law: RegistryRecord,
  article: number,
  title = `${law.title}, члан ${article}.`,
): InstitutionSource {
  return { title, href: `${lawPath(law)}#clan-${article}` };
}

function parentFor(
  parents: Map<string, string>,
  references: string[],
  name: string,
) {
  const parentId = parents.get(references[0]);
  if (
    !parentId ||
    references.some((reference) => parents.get(reference) !== parentId)
  )
    throw new Error(`Could not resolve prosecution hierarchy parent: ${name}`);
  return parentId;
}

export function getProsecutionHierarchy(
  asOf = judicialNetworkDate.format(),
): ProsecutionHierarchyData {
  const network = getJudicialNetwork();
  const prosecutionLaw = requiredRecord(prosecutionLawId);
  const retainedLaw = requiredRecord(retainedNetworkLawId);
  const organizedCrimeLaw = requiredRecord(organizedCrimeLawId);
  const highTechCrimeLaw = requiredRecord(highTechCrimeLawId);
  const warCrimesLaw = requiredRecord(warCrimesLawId);
  const beforeBelgradeChange = asOf < belgradeNetworkStart;
  const organization = (article: number) =>
    articleSource(prosecutionLaw, article);
  const changeSource = {
    title: "Измене из 2026. године, члан 8.",
    href: `${lawPath(network.record)}#clan-8-2`,
  };

  function territorialOffice(
    { name, seat, area }: { name: string; seat: string; area?: string },
    level: TerritorialLevel,
    parentId: string,
  ): ProsecutionHierarchyOffice {
    const { role, rosterArticle, roleArticle } = territorialLevels[level];
    const ordinal = /^(Прво|Друго|Треће|Четврто) /u.exec(name)?.[1];
    const sources = [network.source(rosterArticle), organization(roleArticle)];
    const description = [role];
    const department = area?.split(", са одељењем ")[1];
    if (department) description.push(`Има одељење ${department}.`);
    if (level === "appeal" && seat === "Београд") {
      description.push("Поступа и пред Привредним апелационим судом.");
    }
    if (level === "higher" && anticorruptionSeats.has(seat)) {
      description.push(
        "Његово посебно одељење поступа у одређеним предметима корупције на подручју апелационог суда.",
      );
      sources.push(articleSource(organizedCrimeLaw, 14));
    }
    if (level === "higher" && seat === "Београд") {
      description.push(
        "Посебно одељење за борбу против високотехнолошког криминала поступа за целу Србију.",
      );
      sources.push(articleSource(highTechCrimeLaw, 4));
    }
    if (name === thirdBelgradeOffice) {
      description.push(
        beforeBelgradeChange
          ? "До 1. марта 2027. покрива Земун, Нови Београд и Сурчин. Од тог датума покрива Нови Београд."
          : "Покрива Нови Београд.",
      );
      sources.push(network.source(3), changeSource);
    }
    if (name === fourthBelgradeOffice) {
      description.push("Покрива Земун и Сурчин.");
      sources.push(network.source(3), changeSource);
    }

    return {
      id: territorialId(level, seat, ordinal),
      contact: prosecutionContacts[name],
      name,
      label: ordinal ? `${seat} · ${ordinal.toLowerCase()}` : seat,
      seat,
      role: description.join(" "),
      parentId,
      level,
      sources,
    };
  }

  // Articles 4 and 6 identify the higher and appellate court districts.
  const appealForHigherSeat = new Map(
    network
      .roster(6)
      .flatMap(({ seat, area }) =>
        courtSeatReferences(area).map(
          (higherSeat) => [higherSeat, territorialId("appeal", seat)] as const,
        ),
      ),
  );
  const higherForBasicCourt = new Map(
    network
      .roster(4)
      .flatMap(({ seat, area }) =>
        basicCourtReferences(area).map(
          (court) => [court, territorialId("higher", seat)] as const,
        ),
      ),
  );

  const appeal = network
    .roster(11)
    .map((office) => territorialOffice(office, "appeal", supremeId));
  const higher = network
    .roster(10)
    .map((office) =>
      territorialOffice(
        office,
        "higher",
        parentFor(appealForHigherSeat, [office.seat], office.name),
      ),
    );
  const basic = network
    .roster(9)
    .filter(
      ({ name }) => !beforeBelgradeChange || name !== fourthBelgradeOffice,
    )
    .map((office) =>
      territorialOffice(
        office,
        "basic",
        parentFor(
          higherForBasicCourt,
          prosecutionCourtReferences(office.area),
          office.name,
        ),
      ),
    );

  higher.push({
    ...territorialOffice(
      {
        name: "Више јавно тужилаштво у Косовској Митровици",
        seat: kosovoMitrovica,
      },
      "higher",
      territorialId("appeal", "Ниш"),
    ),
    transitionalNote: kosovoNote,
    sources: [
      network.source(17),
      articleSource(
        retainedLaw,
        10,
        "Закон о седиштима и подручјима из 2008. године, члан 10. тачка 7)",
      ),
      organization(34),
    ],
  });
  basic.push({
    ...territorialOffice(
      {
        name: "Основно јавно тужилаштво у Косовској Митровици",
        seat: kosovoMitrovica,
      },
      "basic",
      territorialId("higher", kosovoMitrovica),
    ),
    transitionalNote: kosovoNote,
    sources: [
      network.source(17),
      articleSource(
        retainedLaw,
        9,
        "Закон о седиштима и подручјима из 2008. године, члан 9. тачка 11)",
      ),
      organization(35),
    ],
  });

  for (const offices of [appeal, higher, basic]) {
    offices.sort((left, right) => seatOrder.compare(left.seat, right.seat));
  }

  return {
    offices: [
      {
        id: supremeId,
        contact: supremeProsecutionContact,
        name: "Врховно јавно тужилаштво",
        label: "Врховно ЈТ",
        seat: "Београд",
        parentId: null,
        level: "supreme",
        role: "Највише јавно тужилаштво у Србији прати и усмерава рад јавних тужилаштава. Поступа пред Врховним судом и подноси ванредна правна средства кад закон то предвиђа.",
        sources: [organization(14), organization(31)],
      },
      ...appeal.flatMap((appealOffice) => [
        appealOffice,
        ...higher
          .filter(({ parentId }) => parentId === appealOffice.id)
          .flatMap((higherOffice) => [
            higherOffice,
            ...basic.filter(({ parentId }) => parentId === higherOffice.id),
          ]),
      ]),
      {
        id: "organizovani-kriminal",
        contact:
          prosecutionContacts["Јавно тужилаштво за организовани криминал"],
        name: "Јавно тужилаштво за организовани криминал",
        label: "Организовани криминал",
        seat: "Београд",
        parentId: supremeId,
        level: "special",
        role: "Кривично гони учиниоце организованог криминала, тероризма и законом одређених облика корупције. Поступа пред надлежним судовима у првом и другом степену.",
        sources: [organization(33), articleSource(organizedCrimeLaw, 5)],
      },
      {
        id: "ratni-zlocini",
        contact: prosecutionContacts["Јавно тужилаштво за ратне злочине"],
        name: "Јавно тужилаштво за ратне злочине",
        label: "Ратни злочини",
        seat: "Београд",
        parentId: supremeId,
        level: "special",
        role: "Кривично гони учиниоце ратних злочина и других законом одређених дела против човечности и међународног права. Поступа пред надлежним судовима у првом и другом степену.",
        sources: [organization(33), articleSource(warCrimesLaw, 4)],
      },
    ],
    sourceDate: network.record.fetchedAt.slice(0, 10),
    sources: [
      organization(14),
      network.source(4),
      network.source(6),
      network.source(12),
      network.source(17),
      {
        title: "Закон о јавном тужилаштву у ПИС-у",
        href: prosecutionLaw.sourceUrl,
      },
      {
        title: "Закон о седиштима и подручјима у ПИС-у",
        href: network.record.sourceUrl,
      },
      {
        title: "Задржане одредбе закона из 2008. године у ПИС-у",
        href: retainedLaw.sourceUrl,
      },
    ],
    ...(beforeBelgradeChange && {
      transition: {
        effectiveDate: belgradeNetworkStart,
        source: changeSource,
      },
    }),
  };
}
