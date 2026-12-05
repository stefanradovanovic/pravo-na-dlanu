export const voteBurstMs = 980;
export const voteSparkSize = 0.125;
export const voteGlowColor = "#5ce83d";

export const voteSparks = Array.from({ length: 32 }, (_, index) => {
  const angle = (index / 32) * Math.PI * 2;
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  const edge = Math.max(Math.abs(x), Math.abs(y));
  return {
    x,
    y,
    edgeX: (x * 0.48) / edge,
    edgeY: (y * 0.48) / edge,
    reach: 0.1 + ((index * 11) % 9) * 0.026,
    delay: (index % 6) * 22,
    color: index % 4 === 0 ? "#fff5bc" : "#c6ff89",
  };
});

export function createVoteSparkImage() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const halo = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  halo.addColorStop(0, "rgba(255,255,255,0.9)");
  halo.addColorStop(0.36, "rgba(255,255,255,0.5)");
  halo.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "white";
  ctx.beginPath();
  ctx.moveTo(32, 8);
  ctx.lineTo(37, 27);
  ctx.lineTo(53, 32);
  ctx.lineTo(37, 37);
  ctx.lineTo(32, 56);
  ctx.lineTo(27, 37);
  ctx.lineTo(11, 32);
  ctx.lineTo(27, 27);
  ctx.closePath();
  ctx.fill();
  return canvas;
}

export function voteSparkTravel(progress: number) {
  return 1 - (1 - progress) ** 3;
}

export function voteSparkOpacity(progress: number) {
  return Math.sin(Math.PI * progress) ** 0.65;
}
