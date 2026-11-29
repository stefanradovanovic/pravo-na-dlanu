import type { Metadata } from "next";
import { getCourtHierarchy } from "@/lib/court-hierarchy";
import { siteMetadata } from "@/lib/social-metadata";
import { InstitutionSources } from "../institution-sources";
import { SourceAccessDate } from "../ministry-profile";
import { UpcomingTerritorialChange } from "../territorial-directory-parts";
import { CourtExplorer } from "./court-explorer";
import "../institutions.css";
import "../institution-directory.css";
import "../court-directory.css";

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
    <main id="main" className="institution-page prosecution-page">
      <header className="institution-intro">
        <a className="text-link" href="/institucije#institucija-sudovi">
          ← Именик судова
        </a>
        <h1>Мапа судова Србије</h1>
        <p className="heading-description">
          Изаберите суд да видите шта решава, које подручје обухвата и са којим
          је судовима повезан.
        </p>
      </header>
      <CourtExplorer entries={entries} connections={connections} />
      <details className="mt-6">
        <summary>Извори и обухват мапе</summary>
        <p className="my-3">
          Мапа обухвата све самосталне судове опште и посебне надлежности из
          законске мреже. Везе из члана 18. Закона о уређењу судова приказују
          непосредно више судове. Врста одлуке и поступка одређује који правни
          лек је доступан. О појединачном предмету одлучује независан суд.
        </p>
        <p className="my-3">
          Одељења Управног и Прекршајног апелационог суда имају посебне тачке.
          Остале судске јединице и одељења наведени су у опису подручја матичног
          суда према именику. Уставни суд је приказан засебно због своје уставне
          надлежности.
        </p>
        <p className="my-3">
          Три суда у Косовској Митровици означена су према прелазним одредбама.
          Њихови описи наводе судове који привремено врше надлежност.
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
      </details>
    </main>
  );
}
