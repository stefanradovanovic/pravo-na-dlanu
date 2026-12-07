import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { build } from "esbuild";

export const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export const cacheRoot = path.resolve(".next/cache/pravo");

// Trace local imports, including JSON and aliased modules. Callers supply
// dynamic filesystem inputs separately. The lockfile covers external packages.
export async function codeKey(entry: string, extra: string[] = []) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    packages: "external",
    platform: "node",
    format: "esm",
    write: false,
    metafile: true,
    logLevel: "silent",
  });
  const files = [
    ...Object.keys(result.metafile.inputs),
    "package-lock.json",
    "tsconfig.json",
    ...extra,
  ].sort();
  const hashes = [];
  for (const file of files)
    hashes.push([file, digest(await fs.readFile(file))]);
  return digest(
    JSON.stringify([process.version, process.platform, process.arch, hashes]),
  );
}

// One replaceable entry per output keeps storage bounded across revisions.
// A missing, truncated or mismatched entry is always a cache miss.
export async function readCache(file: string, key: string) {
  try {
    const data = gunzipSync(await fs.readFile(file));
    const value = data.subarray(64).toString();
    return data.subarray(0, 64).toString() === digest(key + value)
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}
export async function writeCache(file: string, key: string, value: string) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = file + "." + randomUUID();
  await fs.writeFile(temp, gzipSync(digest(key + value) + value, { level: 1 }));
  await fs.rename(temp, file);
}
export async function packDirectory(root: string) {
  const files: [string, string][] = [];
  for (const name of await fs.readdir(root, { recursive: true })) {
    const file = path.join(root, name);
    if ((await fs.stat(file)).isFile())
      files.push([
        name.split(path.sep).join("/"),
        (await fs.readFile(file)).toString("base64"),
      ]);
  }
  return JSON.stringify(files);
}
export async function unpackDirectory(root: string, data: string) {
  for (const [name, bytes] of JSON.parse(data) as [string, string][]) {
    const file = path.resolve(root, name);
    if (!file.startsWith(path.resolve(root) + path.sep))
      throw Error("Invalid search cache path");
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, Buffer.from(bytes, "base64"));
  }
}
