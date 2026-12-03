import { SourceLink } from "@/components/source-link";
import Image from "next/image";
import { electionPortraits } from "../../../content/elections/portraits";

export function LeaderPortrait({ id }: { id: string }) {
  const portrait = electionPortraits[id];
  return (
    <figure className="party-portrait">
      <Image
        unoptimized
        src={portrait.src}
        width={384}
        height={480}
        alt={portrait.name}
      />
      <figcaption>
        <SourceLink href={portrait.sourceUrl}>{portrait.credit}</SourceLink> · {portrait.license}
      </figcaption>
    </figure>
  );
}
