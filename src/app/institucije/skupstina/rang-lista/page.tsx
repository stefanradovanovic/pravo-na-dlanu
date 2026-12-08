import directory from "../../../../../content/assembly-directory.json";
import { siteMetadata } from "@/lib/social-metadata";
import { assemblyPath } from "@/lib/assembly-site";
import { AssemblyShell } from "../assembly-shell";
import { RatingRanking } from "./rating-ranking";

export const metadata = {
  ...siteMetadata("/institucije/skupstina/rang-lista"),
  title: "Табела",
  description:
    "Недељна табела народних посланика по нето поенима, са укупним поенима, просечном оценом и бројем гласова и опомена посетилаца.",
};

export default function AssemblyRankingPage() {
  return (
    <AssemblyShell
      title={metadata.title}
      backHref={assemblyPath + "#mapa-poslanika"}
      description="Посланици по нето поенима"
      accessedAt={directory.accessedAt}
    >
      <RatingRanking
        term={directory.term}
        members={directory.members.map(({ id, name }) => ({ id, name }))}
      />
    </AssemblyShell>
  );
}
