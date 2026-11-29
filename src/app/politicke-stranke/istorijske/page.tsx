import type { Metadata } from "next";
import Link from "next/link";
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

export default function HistoricalPartiesPage() {
  return (
    <>
      <PartyHeader historical />
      <div className="party-history">
        <nav aria-label="Хронологија странака">
          <h2>Кроз време</h2>
          {historicalParties.map((p) => (
            <a key={p.id} href={`#${p.id}`}>
              <strong>{p.year}.</strong> {p.title}
            </a>
          ))}
        </nav>
        <section aria-label="Историјске странке">
          <p className="party-coverage">
            Избор из страначког живота Србије и југословенске краљевине. Изабери
            годину за причу о странци и њеним лидерима.
          </p>
          {historicalParties.map((p) => (
            <article key={p.id} id={p.id} className="party-story">
              <div>
                <span className="party-year">{p.year}.</span>
                <h2>{p.title}</h2>
                <p>{p.description}</p>
                <p>
                  <strong>{p.role}</strong> ·{" "}
                  {electionPortraits[p.portrait].name}
                </p>
                <div className="party-fact">
                  <strong>Занимљивост</strong>
                  <p>{p.fact}</p>
                  <a href={historicalSource}>Историјски архив Београда</a>
                </div>
                <Link href={`/izbori#${p.election}`}>{p.electionLabel} →</Link>
              </div>
              <LeaderPortrait id={p.portrait} />
            </article>
          ))}
        </section>
      </div>
    </>
  );
}
