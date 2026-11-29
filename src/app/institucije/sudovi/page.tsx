import { InstitutionHierarchyMap } from "../hierarchy/institution-hierarchy-map";
import { mapLabels } from "../hierarchy/map-labels";
import { courtKeywords } from "@/lib/court-hierarchy-search";
import type { Metadata } from "next";
import { getCourtHierarchy } from "@/lib/court-hierarchy";
import { siteMetadata } from "@/lib/social-metadata";
import { InstitutionSources } from "../institution-sources";
import { SourceAccessDate } from "../ministry-profile";
import { UpcomingTerritorialChange } from "../territorial-directory-parts";

export const metadata: Metadata = {
  ...siteMetadata("/institucije/sudovi"),
  title: "Мапа судова Србије",
  description:
    "Истражите судове Србије, њихова подручја, одељења и везе. Изаберите суд да сазнате шта решава и који суд одлучује о жалби.",
};

export default function CourtMapPage() {
  const { entries, connections, sources, sourceDate, transition } =
    getCourtHierarchy();
  return (
    <InstitutionHierarchyMap
      header={{
        title: "Мапа судова Србије",
        description:
          "Изаберите суд да видите шта решава, које подручје обухвата и са којим је судовима повезан.",
        backHref: "/institucije#institucija-sudovi",
        backLabel: "Именик судова",
      }}
      content={{
        copy: mapLabels.courts,
        entries: entries.map((entry) => ({
          ...entry,
          searchKeywords: courtKeywords(entry),
          paragraphs: [
            entry.area,
            ...(entry.level === "basic"
              ? [
                  "О жалби на пресуду у спору мале вредности одлучује виши суд. О жалби на пресуду у спору о отказу уговора о раду одлучује апелациони суд.",
                ]
              : []),
          ].filter((text): text is string => Boolean(text)),
          ...(entry.level === "constitutional" && {
            placement: "detached" as const,
            subtitle: "Самосталан уставни орган",
          }),
        })),
        connections,
        visitInformation: true,
        countLabel: `Судови опште и посебне надлежности · ${entries.filter((entry) => entry.level !== "department" && entry.level !== "constitutional").length} · Одељења ван седишта · ${entries.filter((entry) => entry.level === "department").length} · Уставни суд`,
      }}
      sources={
        <>
          <p className="my-3">
            Мапа обухвата све самосталне судове опште и посебне надлежности из
            законске мреже. Везе из члана 18. Закона о уређењу судова приказују
            непосредно више судове. Врста одлуке и поступка одређује који правни
            лек је доступан. О појединачном предмету одлучује независан суд.
          </p>
          <p className="my-3">
            Одељења Управног и Прекршајног апелационог суда имају посебне тачке.
            Остале судске јединице и одељења наведени су у опису подручја
            матичног суда према именику. Уставни суд је приказан засебно због
            своје уставне надлежности.
          </p>
          <p className="my-3">
            Три суда у Косовској Митровици означена су према прелазним
            одредбама. Њихови описи наводе судове који привремено врше
            надлежност.
          </p>
          {transition?.changes.map((change) => (
            <UpcomingTerritorialChange
              key={change.court}
              effectiveDate={transition.effectiveDate}
              source={transition.source}
              description={change.description}
            />
          ))}
          <InstitutionSources sources={sources} />
          <p className="mt-3">
            <SourceAccessDate accessedAt={sourceDate} />
          </p>
        </>
      }
    />
  );
}
