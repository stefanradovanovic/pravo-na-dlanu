import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  readCache,
  writeCache,
  packDirectory,
  unpackDirectory,
  codeKey,
} from "../scripts/build-cache";
import { restoreTranscriptions } from "../scripts/transcriptions";
import { getRegistry, getLawDocument } from "../src/lib/registry";
import { articleHeadings } from "../src/lib/document-navigation";

test("cache restores binary search fragments and rejects stale, missing and truncated entries", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "law-cache-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "cache.gz"),
    source = path.join(dir, "source"),
    out = path.join(dir, "out");
  await fs.mkdir(path.join(source, "nested"), { recursive: true });
  const bytes = Buffer.from([0, 255, 17]);
  await fs.writeFile(path.join(source, "nested", "index"), bytes);
  assert.equal(await readCache(file, "a"), undefined);
  await writeCache(file, "a", await packDirectory(source));
  assert.equal(await readCache(file, "b"), undefined);
  await unpackDirectory(out, (await readCache(file, "a"))!);
  assert.deepEqual(await fs.readFile(path.join(out, "nested", "index")), bytes);
  await fs.truncate(file, 10);
  assert.equal(await readCache(file, "a"), undefined);
  await assert.rejects(
    unpackDirectory(out, JSON.stringify([["../escape", ""]])),
  );
});
test("cache key follows imported modules and dynamic inputs", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "law-inputs-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const entry = path.join(dir, "entry.ts"),
    dep = path.join(dir, "dep.ts"),
    extra = path.join(dir, "data");
  await fs.writeFile(entry, 'import "./dep"');
  await fs.writeFile(dep, "export const value=1");
  await fs.writeFile(extra, "one");
  const key = () => codeKey(entry, [extra]);
  const first = await key();
  assert.equal(await key(), first);
  await fs.writeFile(dep, "export const value=2");
  const second = await key();
  assert.notEqual(second, first);
  await fs.writeFile(extra, "two");
  assert.notEqual(await key(), second);
});
test("refresh retains the Gazette text and blocks a changed register source", async () => {
  const records = structuredClone(getRegistry().records);
  const law = records.find((r) => r.registryId === "423048")!;
  const { markdown } = getLawDocument(law.id)!;
  assert.equal(articleHeadings(markdown).length, 11);
  assert.match(markdown, /2,75 милиона USD/);
  delete law.transcription;
  law.textStatus = "source-only";
  const bodies = new Map<string, string>();
  await restoreTranscriptions(records, bodies, false);
  assert.equal(bodies.get(law.id), markdown);
  assert.equal(law.textStatus, "complete");
  law.sha256 = "changed";
  await assert.rejects(
    restoreTranscriptions(records, bodies, false),
    /Review transcription/,
  );
});
