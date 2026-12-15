import { preparePreviewFonts, previewIndex } from "./share-previews";
import {
  cacheRoot,
  codeKey,
  digest,
  readCache,
  writeCache,
} from "./build-cache";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import { build } from "esbuild";
import { load } from "cheerio";
import { FullLawDocument } from "../src/components/full-law-document";
import { ReaderControl, type ReaderControlProps } from "../src/reader/controls";
import { escapeHtml, inlineJson } from "../src/reader/serialization";
import {
  getRegistry,
  getLawDocument,
  findLearningLaw,
} from "../src/lib/registry";
import { getLibrary } from "../src/lib/content";
import { lawMetadata } from "../src/lib/law-metadata";
import { lawPath, type RegistryRecord } from "../src/lib/registry-types";
import { siteName, siteUrl } from "../src/lib/social-metadata";
import { MobileNavigationLinks } from "../src/components/mobile-navigation-links";
import { supportControls } from "../src/reader/support-controls";
import { HeaderSearch } from "../src/components/header-search";
import { SiteNavigationGroup } from "../src/components/site-navigation-group";
import { siteNavigation } from "../src/components/site-navigation";
import { ThemeToggle } from "../src/components/theme-toggle";

const root = path.resolve("out");
const records = getRegistry().records;
// Reuse the exported layout and CSS URLs. The generator does not duplicate the
// site's header/footer/styles or depend on private Next.js manifest formats.
const $ = load(
  await fs.readFile(
    path.join(root, "propisi", `${records[0].slug}.html`),
    "utf8",
  ),
);
assert.equal($("main#main").length, 1, "Missing standalone reader shell");
assert.ok($('link[rel="stylesheet"]').length, "Missing shared stylesheets");
assert.equal(
  $("head script#site-theme-init").length,
  1,
  "Missing theme initializer",
);
$(
  "script:not(#site-theme-init), link[as=script], link[rel=modulepreload]",
).remove();
$("head title").text("LAW_PAGE_TITLE_PLACEHOLDER");
$('head link[rel="canonical"]').attr("href", "LAW_PAGE_URL_PLACEHOLDER");
$('head meta[property="og:title"], head meta[name="twitter:title"]').attr(
  "content",
  "LAW_PAGE_TITLE_PLACEHOLDER",
);
$(
  'head meta[name="description"], head meta[property="og:description"], head meta[name="twitter:description"]',
).attr("content", "LAW_PAGE_DESCRIPTION_PLACEHOLDER");
$('head meta[property="og:url"]').attr("content", "LAW_PAGE_URL_PLACEHOLDER");
const socialTags = $('head meta[property^="og:"], head meta[name^="twitter:"]')
  .map((_, tag) => $.html(tag))
  .get()
  .join("");
$("main#main").replaceWith("LAW_PAGE_BODY_PLACEHOLDER");
assert.equal(
  $("nav.mobile-navigation").length,
  1,
  "Missing mobile navigation shell",
);
$("nav.mobile-navigation").replaceWith("LAW_PAGE_NAVIGATION_PLACEHOLDER");
for (const [id, content] of Object.entries(supportControls)) {
  const shell = $("#" + id);
  assert.equal(shell.length, 1, "Missing support shell " + id);
  shell.html(renderToString(content, { identifierPrefix: id }));
}
const headerSearch = $("#site-header-search");
assert.equal(headerSearch.length, 1, "Missing header search shell");
headerSearch.html(
  renderToString(<HeaderSearch />, { identifierPrefix: "site-header-search" }),
);
for (const item of siteNavigation) {
  if (!("group" in item)) continue;
  const id = `site-header-${item.group}`;
  const shell = $(`#${id}`);
  assert.equal(shell.length, 1, `Missing navigation group ${id}`);
  shell.html(
    renderToString(<SiteNavigationGroup group={item.group} />, {
      identifierPrefix: id,
    }),
  );
}

const themeToggle = $("#site-theme-toggle");
assert.equal(themeToggle.length, 1, "Missing theme toggle shell");
themeToggle.html(
  renderToString(<ThemeToggle />, { identifierPrefix: "site-theme-toggle" }),
);

async function resetGeneratedDirectory(name: string) {
  assert.ok(["propisi", "zakoni", "reader-assets"].includes(name));
  const target = path.resolve(root, name);
  assert.equal(path.dirname(target), root);
  // Never follow a symlink into a different workspace during generated cleanup.
  assert.equal(await fs.realpath(root), root);
  const stat = await fs.lstat(target).catch(() => null);
  assert.ok(!stat?.isSymbolicLink(), `Unexpected symlink: ${target}`);
  await fs.rm(target, { recursive: true, force: true });
  await fs.mkdir(target, { recursive: true });
}
for (const name of ["propisi", "zakoni", "reader-assets"])
  await resetGeneratedDirectory(name);
const previewFolder = path.join(root, "reader-assets", "previews");
await preparePreviewFonts(previewFolder);
const assets = await build({
  entryPoints: ["src/reader/entry.tsx", "src/reader/redirect.ts"],
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "browser",
  target: "es2020",
  minify: true,
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_ASSEMBLY_VIEW_ONLY": JSON.stringify(
      process.env.NEXT_PUBLIC_ASSEMBLY_VIEW_ONLY || "",
    ),
    "process.env.NEXT_PUBLIC_ASSEMBLY_MODEL_URL": JSON.stringify(
      process.env.NEXT_PUBLIC_ASSEMBLY_MODEL_URL || "",
    ),
    "process.env.NEXT_PUBLIC_ASSEMBLY_PREVIEW_PORT": JSON.stringify(
      process.env.NEXT_PUBLIC_ASSEMBLY_PREVIEW_PORT || "",
    ),
  },
  outdir: path.join(root, "reader-assets"),
  entryNames: "[name]-[hash]",
  chunkNames: "chunk-[hash]",
  metafile: true,
});
function entryUrl(entryPoint: string) {
  const output = Object.entries(assets.metafile.outputs).find(
    ([, value]) => value.entryPoint === entryPoint,
  )?.[0];
  assert.ok(output, `Missing browser entry: ${entryPoint}`);
  return "/" + path.relative(root, output).replaceAll("\\", "/");
}
const readerUrl = entryUrl("src/reader/entry.tsx");
const redirectUrl = entryUrl("src/reader/redirect.ts");
$("body").append(`<script type="module" src="${readerUrl}"></script>`);
const template = $.html();

function island(id: string, props: unknown, element: ReactElement) {
  // SSR and hydration use the same isolated root and useId prefix. Wrappers
  // have no layout box, preserving sticky/grid behavior of the existing UI.
  const html = renderToString(element, { identifierPrefix: id });
  return (
    <>
      <div
        id={id}
        data-reader-control=""
        style={{ display: "contents" }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <script
        id={`${id}-props`}
        type="application/json"
        dangerouslySetInnerHTML={{ __html: inlineJson(props) }}
      />
    </>
  );
}
function renderControl(props: ReaderControlProps) {
  return island(`reader-${props.kind}`, props, <ReaderControl {...props} />);
}
function fillLawMetadata(html: string, record: RegistryRecord) {
  const { title, description } = lawMetadata(record);
  return html
    .replaceAll("LAW_PAGE_TITLE_PLACEHOLDER", () =>
      escapeHtml(`${title} | ${siteName}`),
    )
    .replaceAll("LAW_PAGE_DESCRIPTION_PLACEHOLDER", () =>
      escapeHtml(description),
    )
    .replaceAll("LAW_PAGE_URL_PLACEHOLDER", () =>
      escapeHtml(siteUrl(lawPath(record))),
    );
}

async function writeRedirect(file: string, record: RegistryRecord) {
  const href = lawPath(record);
  const metadata = fillLawMetadata(socialTags, record);
  const html = `<!doctype html><html lang="sr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Пропис је премештен</title><link rel="canonical" href="${escapeHtml(siteUrl(href))}">${metadata}</head><body><main><p>Пропис је премештен на читљиву адресу.</p><a data-law-redirect href="${escapeHtml(href)}">Отворите пропис →</a></main><script type="module" src="${redirectUrl}"></script></body></html>`;
  await fs.writeFile(file, html);
}

// Cache only the body. Always apply this build's shell, asset hashes,
// navigation, metadata and redirects. Learning links depend on catalog titles.
const renderer = await codeKey("scripts/export-law-pages.tsx", [
  "content/learning.json",
  "content/laws.json",
  "content/quiz-questions.md",
]);
const learningIds = getLibrary().laws.map((law) => findLearningLaw(law.id)?.id);
let reused = 0;
for (const [index, record] of records.entries()) {
  const document = getLawDocument(record.id);
  assert.ok(document, `Missing document: ${record.id}`);
  const file = path.join(cacheRoot, "laws", digest(record.id) + ".gz");
  const key = digest(
    JSON.stringify([
      renderer,
      learningIds,
      document,
      process.env.NEXT_PUBLIC_ASSEMBLY_PREVIEW_PORT,
    ]),
  );
  let body = await readCache(file, key);
  if (body !== undefined) reused++;
  else {
    body = renderToStaticMarkup(
      <FullLawDocument {...document} renderControl={renderControl} />,
    );
    await writeCache(file, key, body);
  }
  await fs.writeFile(
    path.join(previewFolder, record.slug + ".json"),
    JSON.stringify(previewIndex(body, record.title)),
  );
  const href = lawPath(record);
  const html = fillLawMetadata(template, record)
    .replace("LAW_PAGE_BODY_PLACEHOLDER", () => body)
    .replace("LAW_PAGE_NAVIGATION_PLACEHOLDER", () =>
      renderToStaticMarkup(<MobileNavigationLinks pathname={href} />),
    );
  await fs.writeFile(path.join(root, "propisi", `${record.slug}.html`), html);
  await writeRedirect(path.join(root, "propisi", `${record.id}.html`), record);
  if ((index + 1) % 100 === 0)
    console.log(`Exported ${index + 1}/${records.length} standalone law pages`);
}
for (const law of getLibrary().laws) {
  const record = findLearningLaw(law.id);
  assert.ok(record, `Missing learning-law redirect: ${law.id}`);
  await writeRedirect(path.join(root, "zakoni", `${law.id}.html`), record);
}
console.log(
  `Exported all ${records.length} laws from Markdown with isolated reader controls.`,
);

console.log("Reused " + reused + " of " + records.length + " law bodies.");
