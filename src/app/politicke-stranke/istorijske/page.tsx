import { SourceLink } from "@/components/source-link";
import type { Metadata } from "next";
import Link from "next/link";
import { PageIndex, PageIndexDrawer } from "@/components/page-index";
import { siteMetadata } from "@/lib/social-metadata";
import {
  historicalParties,
  historicalSource,
} from "../../../../content/parties/history";
import { electionPortraits } from "../../../../content/elections/portraits";
import { LeaderPortrait } from "../portrait";
import { PartyHeader } from "../party-header";

export const metadata: Metadata = {
  ...siteMetadata("/politicke-stranke/istorijske"),
  title: "Историјске политичке странке",
  description:
    "Изабране странке Кнежевине Србије и југословенске краљевине кроз портрете, записе и изборе.",
};

const index = {
  title: "Кроз време",
  label: "Хронологија странака",
  contentId: "istorijske-stranke",
  barId: "hronologija-stranaka",
  items: historicalParties.map((party) => ({
    id: party.id,
    label: party.year + ". " + party.title,
  })),
};

export default function HistoricalPartiesPage() {
  return (
    <>
      <PartyHeader historical />
      <div className="parties">
        <div id={index.barId} className="page-index-trigger party-index-bar">
          <PageIndexDrawer {...index} />
        </div>
        <div className="party-history">
          <PageIndex {...index} />
          <section aria-label="Историјске странке" id={index.contentId}>
            <p className="party-coverage">
              Избор из страначког живота Србије и југословенске краљевине.
              Изабери годину за причу о странци и њеним лидерима.
            </p>
            {historicalParties.map((p) => (
              <article
                key={p.id}
                id={p.id}
                className="party-story"
                data-index-entry=""
                tabIndex={-1}
              >
                <div>
                  <span className="party-year">{p.year}.</span>
                  <h2>{p.title}</h2>
                  <p className="heading-description">{p.description}</p>
                  <p>
                    <strong>{p.role}</strong> ·{" "}
                    {electionPortraits[p.portrait].name}
                  </p>
                  <div className="party-fact">
                    <strong>Занимљивост</strong>
                    <p>{p.fact}</p>
                    <SourceLink href={historicalSource}>Историјски архив Београда</SourceLink>
                  </div>
                  <Link href={`/izbori#${p.election}`}>
                    {p.electionLabel} →
                  </Link>
                </div>
                <LeaderPortrait id={p.portrait} />
              </article>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
