import type { Metadata } from "next";
import { getProsecutionHierarchy } from "@/lib/prosecution-hierarchy";
import { siteMetadata } from "@/lib/social-metadata";
import { InstitutionSources } from "../institution-sources";
import { SourceAccessDate } from "../ministry-profile";
import { UpcomingTerritorialChange } from "../territorial-directory-parts";
import { ProsecutionExplorer } from "./prosecution-explorer";
import "../institutions.css";
import "../court-directory.css";
import "../institution-directory.css";

export const metadata: Metadata = {
  ...siteMetadata("/institucije/tuzilastva"),
  title: "Мапа јавних тужилаштава",
  description:
    "Истражите мрежу јавних тужилаштава у Србији. Изаберите тужилаштво да прочитате шта ради и видите његово место у хијерархији.",
};

export default function ProsecutionMapPage() {
  const { offices, sources, sourceDate, transition } = getProsecutionHierarchy();
  return (
    <main id="main" className="institution-page prosecution-page">
      <header className="institution-intro">
        <a
          className="text-link"
          href="/institucije#institucija-javno-tuzilastvo"
        >
          ← Јавно тужилаштво
        </a>
        <h1>Мапа јавних тужилаштава</h1>
        <p className="heading-description">
          Изаберите тужилаштво да видите шта ради и како је повезано са другим
          тужилаштвима.
        </p>
      </header>
      <ProsecutionExplorer offices={offices} />
      <details className="mt-6">
        <summary>Извори и обухват мапе</summary>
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
      </details>
    </main>
  );
}
