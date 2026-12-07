import { UserRound } from "lucide-react";
import portraits from "../card-portraits.json";

export function rankingPortraitSrc(id?: string) {
  return id && Object.hasOwn(portraits.tiles, id)
    ? `/assembly/portraits/${id}.jpg`
    : undefined;
}

export function RankingPortrait({
  id,
  portraitUrl,
}: {
  id?: string | null;
  portraitUrl?: string;
}) {
  if (id === null) {
    return (
      <span
        className="assembly-ranking-portrait assembly-ranking-portrait-empty"
        aria-hidden="true"
      >
        —
      </span>
    );
  }
  const src = portraitUrl ?? rankingPortraitSrc(id);
  return (
    <span className="assembly-ranking-portrait" aria-hidden="true">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- Static and uploaded portrait thumbnails.
        <img src={src} alt="" width={150} height={209} loading="lazy" />
      ) : (
        <UserRound />
      )}
    </span>
  );
}
