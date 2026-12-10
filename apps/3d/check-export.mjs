import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import {
  assemblyModelHref,
  modelsCatalogHref,
} from "../../src/lib/assembly-site.ts";
import { modelPagePaths } from "../../src/lib/public-page-paths.ts";

const output = new URL("./out/", import.meta.url);
const headers = await readFile(new URL("_headers", output), "utf8");
assert.match(
  headers,
  /connect-src[^;\r\n]*\bwss:\/\/pravonadlanu\.com(?:\s|;)/,
);
assert.match(
  headers,
  /connect-src[^;\r\n]*\bhttps:\/\/pravonadlanu\.com(?:\s|;)/,
);
assert.match(headers, /^\/assembly-release\.json\r?\n  Cache-Control: no-store$/m);
const release = JSON.parse(await readFile(new URL("assembly-release.json", output), "utf8"));
assert.equal(release.version, process.env.CF_PAGES_URL || null);
const entries = await readdir(output);
for (const name of [
  "index.html",
  "skupstina.html",
  "404.html",
  "_headers",
  "_redirects",
  "_routes.json",
  "favicon.ico",
  "favicon.png",
  "icon.svg",
]) {
  assert(entries.includes(name), `Missing from 3D export: ${name}`);
}
for (const name of ["pis", "zakoni", "pagefind", "institucije", "_worker.js"]) {
  assert(!entries.includes(name), `Unexpected in 3D export: ${name}`);
}
for (const path of modelPagePaths) {
  const file = path.slice(1) + ".html";
  const page = await readFile(new URL(file, output), "utf8");
  const canonical = page.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  assert(canonical, `Missing canonical URL for ${path}`);
  assert.equal(new URL(canonical).href, new URL(path, assemblyModelHref).href);
  assert.match(
    page,
    /<meta name="robots" content="noindex, nofollow"\s*\/?\s*>/,
  );
  assert.doesNotMatch(page, /id="mapa-poslanika"/);
  const icons = [...page.matchAll(/<link\b[^>]*rel="icon"[^>]*>/g)].map(
    ([tag]) =>
      new URL(tag.match(/href="([^"]+)"/)[1], assemblyModelHref).pathname,
  );
  for (const name of ["favicon.ico", "favicon.png", "icon.svg"])
    assert(icons.includes("/" + name), `Missing ${name} link for ${path}`);
}
for (const name of ["favicon.ico", "icon.svg"])
  assert.deepEqual(
    await readFile(new URL(name, output)),
    await readFile(new URL("../../src/app/" + name, import.meta.url)),
    `3D ${name} differs from the main site`,
  );
assert.deepEqual(
  await readFile(new URL("favicon.png", output)),
  await readFile(new URL("../../public/favicon.png", import.meta.url)),
);
await assert.rejects(stat(new URL("modeli/skupstina.html", output)), {
  code: "ENOENT",
});
assert.match(
  await readFile(new URL("_redirects", output), "utf8"),
  /^\/modeli\/skupstina \/skupstina 301$/m,
);
await assert.rejects(stat(new URL("skupstina/rang-lista.html", output)), {
  code: "ENOENT",
});

const routes = JSON.parse(
  await readFile(new URL("_routes.json", output), "utf8"),
);
assert.deepEqual(routes.include, [
  "/api/assembly-results",
  "/api/assembly-time",
  "/law-titles.json",
]);

async function verifyAssets(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const asset = new URL(
      encodeURIComponent(entry.name) + (entry.isDirectory() ? "/" : ""),
      folder,
    );
    if (entry.isDirectory()) await verifyAssets(asset);
    else {
      const { size } = await stat(asset);
      assert(
        size > 0 && size <= 25 * 1024 * 1024,
        `Invalid Pages asset: ${entry.name}`,
      );
    }
  }
}
await verifyAssets(new URL("assembly/", output));
await stat(new URL("assembly/card-portraits.webp", output));
const redirects = await readFile(new URL("_redirects", output), "utf8");
assert(redirects.split(/\r?\n/).includes("/ " + modelsCatalogHref + " 301"));
const catalogFallback = await readFile(new URL("index.html", output), "utf8");
assert(catalogFallback.includes('href="' + modelsCatalogHref + '"'));

console.log("3D Assembly export verified.");
