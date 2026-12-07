import { rankingPortraitSrc } from "./rang-lista/ranking-portrait";

export type ShareableGrade = {
  score: number;
  memberId?: string;
  name?: string;
};

async function loadPortrait(memberId?: string) {
  const src = rankingPortraitSrc(memberId);
  if (!src) return null;
  const image = new Image();
  image.src = src;
  return image.decode().then(
    () => image,
    () => null,
  );
}

async function boardImage(grades: ShareableGrade[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");

  const portraits = await Promise.all(
    grades.map(({ memberId }) => loadPortrait(memberId)),
  );
  const theme = getComputedStyle(document.documentElement);
  const brand = theme.getPropertyValue("--brand").trim() || "#963e35";
  const ui = theme.getPropertyValue("--type-ui").trim() || "sans-serif";
  const editorial =
    theme.getPropertyValue("--type-editorial").trim() || "serif";
  const gold = ["#f8eee3", "#faf3ea", "#fcf8f1"];

  context.fillStyle = "#fffefa";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = brand;
  context.fillRect(0, 0, canvas.width, 12);
  context.fillStyle = "#282824";
  context.font = `600 64px ${editorial}`;
  context.fillText("Моје оцене", 64, 118);
  context.font = `400 28px ${ui}`;
  context.fillStyle = "#686b60";
  context.fillText(
    `${grades.filter(({ memberId }) => memberId).length} од ${grades.length} оцена додељено`,
    64,
    164,
  );
  context.fillText("Посланик", 80, 238);
  context.textAlign = "right";
  context.fillText("Оцена", 1000, 238);

  for (const [index, { score, name }] of grades.entries()) {
    const top = 256 + index * 82;
    if (gold[index]) {
      context.fillStyle = gold[index];
      context.fillRect(64, top, 952, 82);
    }
    context.fillStyle = "#e2d2ca";
    context.fillRect(64, top + 81, 952, 1);
    context.font = `600 30px ${ui}`;
    context.fillStyle = "#282824";
    context.textAlign = "right";
    context.fillText(String(score), 1000, top + 52);
    const portrait = portraits[index];
    if (portrait) context.drawImage(portrait, 80, top + 13, 40, 56);
    context.font = `${name ? 600 : 400} 30px ${ui}`;
    context.fillStyle = name ? "#282824" : "#686b60";
    context.textAlign = "left";
    context.fillText(name ?? "-", portrait ? 140 : 80, top + 52, 780);
  }

  context.font = `600 28px ${ui}`;
  context.fillStyle = brand;
  context.fillText("Право на длану", 64, 1307);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve),
  );
  if (!blob) throw new Error("The board image could not be created");
  return new File([blob], "moje-ocene.png", { type: "image/png" });
}

export async function shareRatingBoard(grades: ShareableGrade[]) {
  const file = await boardImage(grades);
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Моје оцене" });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError")
        return "cancelled";
    }
  }

  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  return "downloaded";
}
