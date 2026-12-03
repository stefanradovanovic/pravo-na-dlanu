import directory from "../../../../../content/assembly-directory.json";
import { siteMetadata } from "@/lib/social-metadata";
import { AssemblyShell } from "../assembly-shell";
import { RatingRanking } from "./rating-ranking";

export const metadata = {
  ...siteMetadata("/institucije/skupstina/rang-lista"),
  title: "Ранг-листа",
  description:
    "Недељна ранг-листа народних посланика по нето поенима, са укупним поенима, просечном оценом и бројем гласова и опомена посетилаца.",
};

export default function AssemblyRankingPage() {
  return (
    <AssemblyShell
      title={metadata.title}
      backHref="/institucije/skupstina#mapa-poslanika"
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
