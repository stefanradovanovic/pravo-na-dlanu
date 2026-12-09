import { Suspense } from "react";
import directory from "../../../../../content/assembly-directory.json";
import { assemblyVotingPanelPath } from "@/lib/assembly-voting-panel";
import { siteMetadata } from "@/lib/social-metadata";
import { AssemblyVotingPanel } from "./voting-panel";
import "./voting-panel.css";

export const metadata = {
  ...siteMetadata(assemblyVotingPanelPath),
  title: "Гласање у Народној скупштини",
  description:
    "Гласајте у Централном холу и Кабинету председника Народне скупштине, оцените посланике и погледајте резултате.",
};

export default function AssemblyVotingPage() {
  return (
    <Suspense
      fallback={
        <main id="main" className="institution-page">
          <h1>{metadata.title}</h1>
        </main>
      }
    >
      <AssemblyVotingPanel
        term={directory.term}
        members={directory.members.map(({ id, name }) => ({ id, name }))}
      />
    </Suspense>
  );
}
