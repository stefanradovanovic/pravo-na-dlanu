import { InstitutionHierarchyMap } from "../hierarchy/institution-hierarchy-map";
import { mapLabels } from "../hierarchy/map-labels";
import { prosecutionKeywords } from "@/lib/prosecution-hierarchy-search";
import type { Metadata } from "next";
import { getProsecutionHierarchy } from "@/lib/prosecution-hierarchy";
import { siteMetadata } from "@/lib/social-metadata";
import { InstitutionSources } from "../institution-sources";
import { SourceAccessDate } from "../ministry-profile";
import { UpcomingTerritorialChange } from "../territorial-directory-parts";

export const metadata: Metadata = {
  ...siteMetadata("/institucije/tuzilastva"),
  title: "Мапа јавних тужилаштава",
  description:
    "Истражите мрежу јавних тужилаштава у Србији. Изаберите тужилаштво да прочитате шта ради и видите његово место у хијерархији.",
};

export default function ProsecutionMapPage() {
  const { offices, sources, sourceDate, transition } =
    getProsecutionHierarchy();
  return (
    <InstitutionHierarchyMap
      header={{
        title: "Мапа јавних тужилаштава",
        description:
          "Изаберите тужилаштво да видите шта ради и како је повезано са другим тужилаштвима.",
        backHref: "/institucije#institucija-javno-tuzilastvo",
        backLabel: "Јавно тужилаштво",
      }}
      content={{
        copy: mapLabels.prosecutions,
        entries: offices.map((office) => ({
          ...office,
          searchKeywords: prosecutionKeywords(office),
          placement: office.level === "special" ? "below-parent" : undefined,
        })),
        countLabel: `Тужилаштава у мрежи · ${offices.length}`,
        visitInformation: true,
      }}
      sources={
        <>
          <p className="my-3">
            Свака тачка означава самостално јавно тужилаштво. Линија га повезује
            са непосредно вишим тужилаштвом. Опис надлежности је уредничко
            објашњење засновано на прописима.
          </p>
          <p className="my-3">
            Више и основно јавно тужилаштво у Косовској Митровици приказани су
            према прелазним одредбама о законској мрежи тужилаштава.
          </p>
          {transition && (
            <UpcomingTerritorialChange
              {...transition}
              description="Четврто основно јавно тужилаштво у Београду преузима Земун и Сурчин."
            />
          )}
          <InstitutionSources sources={sources} />
          <p className="mt-3">
            <SourceAccessDate accessedAt={sourceDate} />
          </p>
        </>
      }
    />
  );
}
