import { classifyPassages } from "../src/lib/article-sharing";
import { load } from "cheerio";
import type { PreviewLaw } from "../src/lib/share-preview";
import { decompress } from "wawoff2";
import fs from "node:fs/promises";
import path from "node:path";

export async function preparePreviewFonts(folder: string) {
  await fs.mkdir(folder, { recursive: true });
  await fs.copyFile(
    "node_modules/@fontsource-variable/literata/LICENSE",
    path.join(folder, "literata-license.txt"),
  );
  for (const subset of ["latin", "cyrillic"]) {
    const source = await fs.readFile(
      "node_modules/@fontsource-variable/literata/files/literata-" +
        subset +
        "-wght-normal.woff2",
    );
    await fs.writeFile(
      path.join(folder, subset + ".ttf"),
      await decompress(source),
    );
  }
}

// Only publish text from the static law, never arbitrary URL or selection text.
export function previewIndex(body: string, title: string): PreviewLaw {
  const articles: PreviewLaw["articles"] = {};
  const text = body.split('id="tekst-zakona"')[1]?.split("</article>")[0];
  if (text) {
    const $ = load(text.slice(text.indexOf(">") + 1), null, false);
    $("h2[id]").each((_, heading) => {
      const h = $(heading);
      const label = h.find(".reader-article-number").attr("data-label");
      if (!label) return;
      const blocks = h
        .nextUntil("h1,h2,h3,h4,h5,h6")
        .toArray()
        .map((node) => ({
          text: $(node).text(),
          plain: $(node).is("p") && !$(node).find("a,img,sup,sub,br").length,
        }));
      const passages = classifyPassages(blocks);
      const id = h.attr("id")!;
      const summary = (text: string) => {
        const value = text.replace(/\s+/gu, " ").trim();
        return value.length > 220
          ? value.slice(0, 219).replace(/\s+\S*$/u, "") + "…"
          : value;
      };
      articles[id] = { label, opening: summary(blocks[0]?.text ?? "") };
      for (const p of passages) {
        if (p.paragraph)
          articles[id + "-stav-" + p.paragraph] = {
            label: label + " · став " + p.paragraph + ".",
            opening: summary(p.text),
          };
      }
    });
  }
  return { title, articles };
}
