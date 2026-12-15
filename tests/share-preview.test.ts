import { createRequire } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { load } from "cheerio";
import { previewIndex, preparePreviewFonts } from "../scripts/share-previews";
import { previewPage, shareUrl } from "../src/lib/share-preview";
import { shareImage } from "../src/lib/share-image";

const title = "Тест <прописа> & напомена";
const body =
  '<article id="tekst-zakona"><h2 id="clan-2-2"><span class="reader-article-number" data-label="Члан 2. (2. појављивање)"></span></h2><p>Први став.</p><p>Други став.</p><p>*Службени гласник РС, број 1.</p></article>';
const index = previewIndex(body, title);
const canonical = "https://pravonadlanu.com/propisi/test#clan-2-2-stav-2";
const link = shareUrl(canonical);
const preview = {
  ...index.articles["clan-2-2-stav-2"],
  title,
  canonical,
  link,
};

test("public previews preserve repeated article anchors and identify a single paragraph", () => {
  assert.equal(link, "https://pravonadlanu.com/podeli/test/clan-2-2-stav-2");
  assert.equal(preview.opening, "Други став.");
  assert.equal(index.articles["clan-2-2-stav-3"], undefined);
  const $ = load(previewPage(preview));
  assert.equal($("main a").attr("href"), canonical);
  assert.equal(
    $("meta[property='og:description']").attr("content"),
    "Други став.",
  );
  assert.equal($("meta[property='og:image']").attr("content"), link + ".png");
  assert.equal(
    $("meta[property='og:title']").attr("content"),
    "Члан 2. (2. појављивање) · став 2. — " + title,
  );
  assert.equal($("script").length, 1);
});
test("social artwork uses the exported fonts and renders a 1200 by 630 PNG", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "article-fonts-"));
  try {
    await preparePreviewFonts(folder);
    const wasm = await WebAssembly.compile(
      new Uint8Array(
        await readFile(
          createRequire(import.meta.url).resolve(
            "@resvg/resvg-wasm/index_bg.wasm",
          ),
        ),
      ),
    );
    const fonts = await Promise.all(
      ["cyrillic", "latin"].map((name) =>
        readFile(path.join(folder, name + ".ttf")),
      ),
    );
    const bytes = Buffer.from(await shareImage(wasm, fonts, preview));
    assert.equal(bytes.toString("ascii", 1, 4), "PNG");
    assert.deepEqual(
      [bytes.readUInt32BE(16), bytes.readUInt32BE(20)],
      [1200, 630],
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
