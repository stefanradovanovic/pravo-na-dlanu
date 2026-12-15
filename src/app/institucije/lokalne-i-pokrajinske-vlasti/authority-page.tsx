import { SourceLink } from "@/components/source-link";
import { authorityMaps, type AuthorityMap } from "@/lib/authority-maps";
import { getLocalGovernmentPlaces } from "@/lib/local-government-places";
import { buildPlaceHierarchy, provincialStatute } from "@/lib/place-hierarchy";
import { InstitutionSources } from "../institution-sources";
import { InstitutionHierarchyMap } from "../hierarchy/institution-hierarchy-map";
import { mapLabels } from "../hierarchy/map-labels";
import { localGuide } from "./local-guide";
import profiles from "../../../../content/local-government-profiles.json";
import {
  localDirectorySource,
  type LocalGovernmentProfile,
} from "@/lib/local-government-profiles";

const localProfiles: Record<string, LocalGovernmentProfile> = profiles;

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
          searchKeywords:
            local && entry.id.endsWith("-predsednik")
              ? localProfiles[entry.seat]?.leader?.name
              : undefined,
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
        localProfiles: local ? localProfiles : undefined,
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
          {local && (
            <p className="my-3">
              Адресе и службени контакти преузети су из{" "}
              <SourceLink className="text-link" href={localDirectorySource}>
                адресара Министарства државне управе и локалне самоуправе
              </SourceLink>
              . Адресар обухвата 145 од 174 града и општине на мапи. Извори
              података о руководству и фотографијама наведени су у приказу
              сваког места.
            </p>
          )}
        </>
      }
    >
      {!local && (
        <section className="mt-6">
          <h2>Како се одлучује у покрајини?</h2>
          <p className="heading-description">
            На покрајинским изборима грађани бирају посланике Скупштине АП
            Војводине. Скупштина бира Покрајинску владу и надзире њен рад. Влада
            предлаже покрајински буџет, а Скупштина га усваја.
          </p>
        </section>
      )}
    </InstitutionHierarchyMap>
  );
}
