import {
  createVoteSparkImage,
  voteBurstMs,
  voteSparkOpacity,
  voteSparkSize,
  voteSparks,
  voteSparkTravel,
} from "./vote-sparks";

let mask: string | undefined;

export function playArtworkVoteSparks(artwork: HTMLElement) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const width = artwork.clientWidth;
  const height = artwork.clientHeight;
  if (!width || !height) return;
  const field = document.createElement("div");
  field.className = "assembly-artwork-vote-sparks";
  field.setAttribute("aria-hidden", "true");
  artwork.append(field);
  mask ??= `url(${createVoteSparkImage().toDataURL()})`;
  const size = Math.round(width * voteSparkSize * 0.65);
  const animations = voteSparks.map(
    ({ x, y, edgeX, edgeY, reach, delay, color }) => {
      const particle = document.createElement("span");
      particle.style.left = `${(0.5 + edgeX) * 100}%`;
      particle.style.top = `${(0.5 - edgeY) * 100}%`;
      particle.style.width = particle.style.height = `${size}px`;
      particle.style.backgroundColor = color;
      particle.style.maskImage = mask!;
      field.append(particle);
      return particle.animate(
        [0, 0.12, 0.35, 0.6, 0.85, 1].map((progress) => {
          const distance = voteSparkTravel(progress) * reach * width;
          return {
            offset: progress,
            opacity: voteSparkOpacity(progress),
            transform: `translate(${x * distance}px, ${-y * distance - progress * width * 0.22}px)`,
          };
        }),
        { duration: voteBurstMs - delay, delay, fill: "both" },
      ).finished;
    },
  );
  void Promise.allSettled(animations).then(() => field.remove());
  return field;
}
