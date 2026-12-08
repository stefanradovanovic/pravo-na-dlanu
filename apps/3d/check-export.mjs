import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";

const output = new URL("./out/", import.meta.url);
const entries = await readdir(output);
for (const name of [
  "index.html",
  "skupstina.html",
  "404.html",
  "_headers",
  "_routes.json",
]) {
  assert(entries.includes(name), `Missing from 3D export: ${name}`);
}
for (const name of ["pis", "zakoni", "pagefind", "institucije", "_worker.js"]) {
  assert(!entries.includes(name), `Unexpected in 3D export: ${name}`);
}
const ranking = await readFile(
  new URL("skupstina/rang-lista.html", output),
  "utf8",
);
assert.match(ranking, /Посланици по нето поенима/);
const page = await readFile(new URL("skupstina.html", output), "utf8");
assert.match(page, /Народни посланици/);
assert.match(page, /id="mapa-poslanika"/);
assert.match(page, /<meta name="robots" content="noindex, nofollow"\s*\/?\s*>/);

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

console.log("3D Assembly export verified.");
