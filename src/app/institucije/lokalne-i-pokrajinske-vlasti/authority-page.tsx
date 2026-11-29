import { authorityMaps, type AuthorityMap } from "@/lib/authority-maps";
import { getLocalGovernmentPlaces } from "@/lib/local-government-places";
import { buildPlaceHierarchy, provincialStatute } from "@/lib/place-hierarchy";
import { InstitutionSources } from "../institution-sources";
import { InstitutionHierarchyMap } from "../hierarchy/institution-hierarchy-map";
import { mapLabels } from "../hierarchy/map-labels";
import { localGuide } from "./local-guide";

export function AuthorityPage({ scope }: { scope: AuthorityMap }) {
  const local = scope === "local";
  const map = authorityMaps[scope];
  const other = local ? authorityMaps.provincial : authorityMaps.local;
  const places = getLocalGovernmentPlaces().filter(
    (place) => local || place.vojvodina,
  );
  const { entries, connections } = buildPlaceHierarchy(places, scope);
  const cities = new Set(
    places.filter((place) => place.city).map((place) => place.name),
  );
  return (
    <InstitutionHierarchyMap
      header={{
        title: map.title,
        description: map.description,
        backHref: "/institucije",
        backLabel: "Институције",
      }}
      content={{
        copy: mapLabels[scope],
        entries: entries.map((entry) => ({
          ...entry,
          placement:
            local && entry.level === "place"
              ? "row"
              : entry.level === "provincial-government"
                ? "below-parent"
                : undefined,
          guideKey: local
            ? cities.has(entry.seat)
              ? "city"
              : "municipality"
            : undefined,
        })),
        connections,
        guides: local
          ? { city: localGuide(true), municipality: localGuide(false) }
          : undefined,
        countLabel: `${local ? "Градови и општине" : "Градови и општине у АП Војводини"} · ${places.length}`,
      }}
      relatedMap={other}
      sources={
        <>
          {" "}
          <p className="my-3">
            {local
              ? "За свако место приказани су скупштина и законом предвиђени извршни органи које она бира. Градске општине су делови градова."
              : "Испрекидане линије повезују места на територији АП Војводине са покрајинском скупштином."}
          </p>
          <InstitutionSources
            sources={[
              {
                title: "Закон о територијалној организацији Републике Србије",
                href: "/propisi/zakon-o-teritorijalnoj-organizaciji-republike-srbije",
              },
              local
                ? {
                    title: "Закон о локалној самоуправи",
                    href: "/propisi/zakon-o-lokalnoj-samoupravi",
                  }
                : provincialStatute,
            ]}
          />
        </>
      }
    >
      {!local && (
        <section className="mt-6">
          <h2 className="font-semibold">Како се одлучује у покрајини?</h2>
          <p>
            На покрајинским изборима грађани бирају посланике Скупштине АП
            Војводине. Скупштина бира Покрајинску владу и надзире њен рад. Влада
            предлаже покрајински буџет, а Скупштина га усваја.
          </p>
        </section>
      )}
    </InstitutionHierarchyMap>
  );
}
