import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { siteMetadata } from "@/lib/social-metadata";
import { PartyDirectory } from "./party-directory";
import { PartyHeader } from "./party-header";
import { LeaderPortrait } from "./portrait";
import {
  historicalParties,
  historicalSource,
} from "../../../content/parties/history";

export const metadata: Metadata = {
  ...siteMetadata("/politicke-stranke"),
  title: "Активне политичке странке у Србији",
  description:
    "Претражи регистроване странке у Србији и упознај њихове представнике, руководства и историју.",
};

export default function PartiesPage() {
  const featured = historicalParties[0];
  return (
    <>
      <PartyHeader />
      <div className="party-columns">
        <PartyDirectory />
        <aside className="party-feature">
          <LeaderPortrait id={featured.portrait} />
          <h2>Никола Пашић</h2>
          <p>
            {featured.title} · {featured.year}.
          </p>
          <div className="party-fact">
            <p>{featured.fact}</p>
            <a href={historicalSource}>Историјски архив Београда</a>
          </div>
          <Link className="party-next" href="/politicke-stranke/istorijske">
            Истражи историјске странке{" "}
            <ArrowRight aria-hidden="true" size={18} />
          </Link>
        </aside>
      </div>
    </>
  );
}
