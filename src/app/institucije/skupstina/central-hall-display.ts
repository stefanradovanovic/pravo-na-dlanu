import { CanvasTexture, SRGBColorSpace } from "three";

export function centralHallDisplay(redraw: () => void) {
  const canvas = document.createElement("canvas");
  const width = (canvas.width = 1024);
  const height = (canvas.height = 576);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot paint the central hall display");

  const pixels = context.createImageData(width, height);
  const stripes = [
    [153, 45, 71],
    [31, 73, 119],
    [223, 231, 246],
  ];
  for (let x = 0; x < width; x++) {
    const u = x / width;
    const fold = Math.sin(u * 15 + 0.4);
    for (let y = 0; y < height; y++) {
      const v = y / height;
      const clothY = v + 0.037 * fold + 0.017 * Math.sin(u * 25 + v * 4);
      const shade =
        0.94 + 0.1 * Math.cos(u * 18 - v * 4) + 0.05 * Math.cos(u * 28 + v * 5);
      const [red, green, blue] =
        stripes[clothY < 1 / 3 ? 0 : clothY < 2 / 3 ? 1 : 2];
      const index = (y * width + x) * 4;
      pixels.data[index] = red * shade;
      pixels.data[index + 1] = green * shade;
      pixels.data[index + 2] = blue * shade;
      pixels.data[index + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  context.fillStyle = "#544431";
  context.font = "36px Georgia, serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("НАРОДНА СКУПШТИНА", width / 2, height * 0.78);
  const captionY = Math.round(height * 0.13);
  const captionTop = captionY - 24;
  const captionBackground = context.getImageData(0, captionTop, width, 48);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  let captionText = "";

  // Public-domain official emblems, rasterized locally from Wikimedia Commons.
  // https://commons.wikimedia.org/wiki/File:Emblem_of_the_National_Assembly_of_Serbia.svg
  // https://commons.wikimedia.org/wiki/File:Coat_of_arms_of_Serbia_small.svg
  const emblem = new Image();
  const arms = new Image();
  function paintCentered(
    image: HTMLImageElement,
    x: number,
    y: number,
    imageHeight: number,
  ) {
    const imageWidth = (imageHeight * image.naturalWidth) / image.naturalHeight;
    context!.drawImage(
      image,
      x - imageWidth / 2,
      y - imageHeight / 2,
      imageWidth,
      imageHeight,
    );
    texture.needsUpdate = true;
    redraw();
  }
  emblem.onload = () => paintCentered(emblem, width / 2, height * 0.48, 213);
  arms.onload = () => {
    paintCentered(arms, width * 0.17, height * 0.48, 145);
    paintCentered(arms, width * 0.83, height * 0.48, 145);
  };
  emblem.src = "/assembly/assembly-emblem.webp";
  arms.src = "/assembly/lesser-arms.webp";

  return {
    texture,
    setRefreshCaption(text: string) {
      if (captionText === text) return;
      captionText = text;
      context.putImageData(captionBackground, 0, captionTop);
      context.font = "700 34px Arial, sans-serif";
      context.fillStyle = "#fff0de";
      if (text) context.fillText(text, width / 2, captionY, width * 0.58);
      texture.needsUpdate = true;
      redraw();
    },
    dispose() {
      emblem.onload = arms.onload = null;
      texture.dispose();
    },
  };
}
