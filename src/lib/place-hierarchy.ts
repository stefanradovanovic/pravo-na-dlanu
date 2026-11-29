import type { AuthorityMap } from "./authority-maps";
import type {
  HierarchyEntry,
  HierarchyConnection,
  PlaceRelation,
} from "./institution-hierarchy";
import type { InstitutionSource } from "./institution-map";
import { lawSlug } from "./registry-types";

export type GovernmentPlace = {
  name: string;
  city: boolean;
  vojvodina: boolean;
};
const localLaw = "Закон о локалној самоуправи";
const territoryLaw = "Закон о територијалној организацији Републике Србије";
function article(title: string, n: number): InstitutionSource {
  return {
    title: `${title}, члан ${n}.`,
    href: `/propisi/${lawSlug(title)}#clan-${n}`,
  };
}
export const provincialStatute = {
  title: "Статут АП Војводине",
  href: "https://skupstinavojvodine.gov.rs/Strana.aspx?s=statut",
};
export function buildPlaceHierarchy(
  places: GovernmentPlace[],
  scope: AuthorityMap,
) {
  const entries: HierarchyEntry[] = [];
  const connections: HierarchyConnection<PlaceRelation>[] = [];
  const assemblyId = "skupstina-ap-vojvodine";
  for (const { name, city, vojvodina } of places) {
    if (scope === "provincial" && !vojvodina) continue;
    const id = lawSlug(name);
    const assembly = `${id}-skupstina`;
    const executive = city ? "Градоначелник" : "Председник општине";
    const council = city ? "Градско веће" : "Општинско веће";
    const source = article(
      territoryLaw,
      name === "Београд" ? 21 : city ? 20 : 16,
    );
    entries.push({
      id,
      name,
      seat: name,
      level: "place",
      parentId: scope === "provincial" ? assemblyId : null,
      role: `${city ? "Град" : "Општина"} као јединица локалне самоуправе.${vojvodina ? " Налази се на територији АП Војводине." : ""}`,
      sources: vojvodina ? [source, article(territoryLaw, 27)] : [source],
    });
    if (scope === "provincial") {
      connections.push({ parentId: id, childId: assemblyId, kind: "covers" });
      continue;
    }
    function organ(
      key: string,
      title: string,
      role: string,
      parentId: string,
      articles: number[],
    ) {
      entries.push({
        id: key,
        name: `${title} · ${name}`,
        seat: name,
        role,
        parentId,
        level: parentId === id ? "assembly" : "executive",
        sources: [...articles, ...(city ? [66] : [])].map((n) =>
          article(localLaw, n),
        ),
      });
    }
    organ(
      assembly,
      city ? "Скупштина града" : "Скупштина општине",
      "Одборници доносе статут и буџет. Скупштина бира извршне органе и надзире њихов рад.",
      id,
      [28, 32],
    );
    organ(
      id + "-predsednik",
      executive,
      `${executive} представља и заступа ${city ? "град" : "општину"}, председава већу и усмерава рад управе.`,
      assembly,
      [43, 44, 47],
    );
    organ(
      id + "-vece",
      council,
      "Веће предлаже скупштини буџет и друге акте. Стара се о извршавању скупштинских одлука и надзире рад управе.",
      assembly,
      [45, 46],
    );
    connections.push(
      { parentId: id, childId: assembly, kind: "covers" },
      { parentId: assembly, childId: id + "-predsednik", kind: "elects" },
      { parentId: assembly, childId: id + "-vece", kind: "elects" },
    );
  }
  if (scope === "local") return { entries, connections };
  entries.unshift(
    {
      id: assemblyId,
      name: "Скупштина АП Војводине",
      seat: "АП Војводина",
      role: "Покрајински посланици доносе покрајинске скупштинске одлуке и буџет. Скупштина бира Покрајинску владу и надзире њен рад.",
      level: "provincial-assembly",
      parentId: null,
      sources: [provincialStatute],
    },
    {
      id: "pokrajinska-vlada",
      name: "Покрајинска влада",
      seat: "АП Војводина",
      role: "Извршни орган АП Војводине. Предлаже покрајински буџет и извршава одлуке покрајинске скупштине.",
      level: "provincial-government",
      parentId: assemblyId,
      sources: [provincialStatute],
    },
  );
  connections.unshift({
    parentId: assemblyId,
    childId: "pokrajinska-vlada",
    kind: "elects",
  });
  return { entries, connections };
}
export { searchHierarchyEntries as searchPlaceHierarchy } from "./hierarchy-search";
