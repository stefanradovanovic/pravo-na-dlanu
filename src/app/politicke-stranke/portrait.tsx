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
        <a href={portrait.sourceUrl}>{portrait.credit}</a> · {portrait.license}
      </figcaption>
    </figure>
  );
}
