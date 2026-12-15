import type { Metadata } from "next";
import { authorityMaps } from "@/lib/authority-maps";
import { siteMetadata } from "@/lib/social-metadata";
import { LegacyMapFragment } from "./legacy-map-fragment";
import { PageHeading } from "@/components/page-heading";
import "../institutions.css";
import "../institution-directory.css";
import "../court-directory.css";

const title = "Локалне и покрајинске власти";
export const metadata: Metadata = {
  ...siteMetadata("/institucije/lokalne-i-pokrajinske-vlasti"),
  title,
  description:
    "Изаберите мапу локалне самоуправе или мапу покрајинске власти у АП Војводини.",
};

export default function Page() {
  return (
    <main id="main" className="institution-page">
      <LegacyMapFragment />
      <PageHeading
        back={{ href: "/institucije", label: "Институције" }}
        title={title}
      />
      <ul className="grid gap-6">
        {Object.values(authorityMaps).map((map) => (
          <li key={map.href}>
            <h2>
              <a className="text-link" href={map.href}>
                {map.title}
              </a>
            </h2>
            <p className="heading-description">{map.description}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
