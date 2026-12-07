import fs from "node:fs/promises";
import path from "node:path";

import * as pagefind from "pagefind";
import { getRegistry, getLawDocument } from "../src/lib/registry";
import { normalizeSearch } from "../src/lib/search";
import { lawPath } from "../src/lib/registry-types";
import { documentPassages } from "./document-passages";
import {
  cacheRoot,
  codeKey,
  digest,
  packDirectory,
  unpackDirectory,
  readCache,
  writeCache,
} from "./build-cache";
// Preserve the old generated viewer outside the static export on upgrade.
const legacy = path.resolve("public/pdfjs");
const oldViewer = await fs.lstat(legacy).catch((error) => {
  if (error.code !== "ENOENT") throw error;
});
if (oldViewer) {
  if (
    !oldViewer.isDirectory() ||
    (await fs.realpath(legacy)) !== legacy ||
    !(await fs.stat(path.join(legacy, "pdf.worker.min.mjs"))).isFile()
  ) {
    throw new Error(
      "Unexpected public/pdfjs folder. Move it outside public before building.",
    );
  }
  await fs.mkdir(".cache", { recursive: true });
  const backup = await fs.mkdtemp(path.resolve(".cache/legacy-"));
  await fs.rename(legacy, path.join(backup, "pdfjs"));
  console.log("Moved obsolete viewer assets to", backup);
}
const outputPath = path.resolve("public/pagefind");
const cacheFile = path.join(cacheRoot, "search.gz");
const registry = getRegistry();
const inputs = registry.records
  .filter((r) => r.textStatus === "complete")
  .map((r) => [
    r.id,
    r.title,
    lawPath(r),
    digest(getLawDocument(r.id)!.markdown),
  ]);
const key = digest(
  JSON.stringify([await codeKey("scripts/index-search.ts"), inputs]),
);
const cached = await readCache(cacheFile, key);
if (cached !== undefined) {
  await fs.rm(outputPath, { recursive: true, force: true });
  await unpackDirectory(outputPath, cached);
  console.log("Reused search index for " + inputs.length + " laws.");
} else {
  await generate();
  await writeCache(cacheFile, key, await packDirectory(outputPath));
}
// Snapshot timestamps can change without affecting the indexed content.
await fs.writeFile(
  path.join(outputPath, "coverage.json"),
  JSON.stringify({
    indexedDocuments: inputs.length,
    sourceSnapshot: registry.report.finishedAt,
  }),
);
async function generate() {
  const { index, errors } = await pagefind.createIndex({ forceLanguage: "sr" });
  if (!index || errors.length) throw new Error(errors.join("\n"));
  let count = 0;
  const snippetFiles: { id: string; json: string }[] = [];
  try {
    for (const record of getRegistry().records) {
      if (record.textStatus !== "complete") continue;
      const document = getLawDocument(record.id)!;
      const passages = documentPassages(document.markdown);
      snippetFiles.push({ id: record.id, json: JSON.stringify(passages) });
      const { errors } = await index.addCustomRecord({
        url: lawPath(record),
        content: normalizeSearch(
          record.title +
            " " +
            passages.map((passage) => passage.text).join(" "),
        ),
        language: "sr",
        meta: { id: record.id, title: record.title },
        filters: { law: [record.id] },
      });
      if (errors.length) throw new Error(`${record.id}: ${errors.join("\n")}`);
      count++;
    }
    // Discard stale search fragments when the catalog changes scope.
    await fs.rm(outputPath, { recursive: true, force: true });
    const output = await index.writeFiles({ outputPath });
    if (output.errors.length) throw new Error(output.errors.join("\n"));
    const passagesPath = path.join(outputPath, "passages");
    await fs.mkdir(passagesPath, { recursive: true });
    for (const file of snippetFiles) {
      await fs.writeFile(path.join(passagesPath, `${file.id}.json`), file.json);
    }
    console.log(
      `Indexed ${count} complete law documents. Search accepts Cyrillic and Latin.`,
    );
  } finally {
    await pagefind.close();
  }
}
