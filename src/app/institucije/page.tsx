import type { Metadata } from "next";
import { PageHeading } from "@/components/page-heading";
import { getCourtDirectory } from "@/lib/court-directory";
import { institutionGroups } from "@/lib/institution-directory";
import { getProsecutionDirectory } from "@/lib/prosecution-directory";
import { siteMetadata } from "@/lib/social-metadata";
import { InstitutionDirectory } from "./institution-directory";
import "./institutions.css";
import "./institution-directory.css";
import "./court-directory.css";

export const metadata: Metadata = {
  ...siteMetadata("/institucije"),
  title: "Мапа институција Србије",
  description:
    "Министарства, судови, јавна тужилаштва и самостални републички органи Србије. Претражите институције, њихове надлежности и руководиоце.",
};

export default function InstitutionsPage() {
  const courts = getCourtDirectory();
  return (
    <main id="main" className="institution-page">
      <PageHeading title="Мапа институција Србије" />
      <InstitutionDirectory
        groups={institutionGroups}
        courts={courts}
        prosecutions={getProsecutionDirectory(courts)}
      />
    </main>
  );
}
