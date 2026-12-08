import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";

const output = new URL("./out/", import.meta.url);
const entries = await readdir(output);
for (const name of ["index.html", "skupstina.html", "404.html", "_headers"]) {
  assert(entries.includes(name), `Missing from 3D export: ${name}`);
}
for (const name of [
  "pis",
  "zakoni",
  "pagefind",
  "institucije",
  "_worker.js",
  "_routes.json",
]) {
  assert(!entries.includes(name), `Unexpected in 3D export: ${name}`);
}

const page = await readFile(new URL("skupstina.html", output), "utf8");
assert.match(page, /Народна скупштина/);
assert.match(page, /<meta name="robots" content="noindex, nofollow"\s*\/?\s*>/);
assert.match(
  page,
  /https:\/\/pravonadlanu\.com\/institucije\/skupstina#sala-3d/,
);

const assets = new URL("assembly/", output);
for (const name of await readdir(assets)) {
  const { size } = await stat(new URL(name, assets));
  assert(size > 0 && size <= 25 * 1024 * 1024, `Invalid Pages asset: ${name}`);
}

console.log("3D preview export verified.");
