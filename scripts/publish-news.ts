import { readFile, writeFile, appendFile } from "node:fs/promises";
import { load } from "cheerio";
import {
  addNews,
  emergencyCoverage,
  parseNews,
  articleURL,
  studentStatement,
  type Source,
  type Candidate,
} from "./news-publisher";
import { cleanArchive } from "./news-retention";
import { summarizeNews } from "./news-summaries";
import { askEditor, reconcileNews } from "./news-events";
import { compileTopics, matchTopic } from "./news-topics";
import {
  editNews,
  fingerprint,
  rejectionCache,
  type EditorialHealth,
} from "./news-editor";
import { sources } from "./news-sources";
import { timelineSchema } from "../src/lib/timeline-model";
import { normalizePersonName } from "../src/lib/search";

const file = "content/political-timeline.json";
const now = new Date();
async function download(url: string, source: Source, article = false) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(article ? 4000 : 12000),
    redirect: article ? "error" : "follow",
    headers: {
      "user-agent": "PravoNaDlanu/1.0 (+https://pravonadlanu.com/vesti)",
    },
  });
  if (
    !response.ok ||
    new URL(response.url).hostname.replace(/^www\./, "") !==
      new URL(source.url).hostname.replace(/^www\./, "")
  )
    throw Error("HTTP " + response.status);
  const limit = 3_000_000;
  let size = 0;
  const chunks: Uint8Array[] = [];
  if (!response.body) throw Error("Empty response");
  const reader = response.body.getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw Error("Response exceeds size limit");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function collect(source: Source) {
  const results = parseNews(source, await download(source.url, source), now);
  const entries: Candidate[] = [];
  for (const entry of results) {
    if (source.format === "students") {
      const statement = studentStatement(
        entry,
        await download(entry.url, source),
      );
      if (statement) entries.push(statement);
      continue;
    }
    if (entry.title.endsWith("...") || entry.title.endsWith("…")) {
      if (!source.format) continue;
      try {
        const $ = load(await download(entry.url, source));
        const full = $("meta[property='og:title']").attr("content")?.trim();
        if (
          !full ||
          !normalizePersonName(full).startsWith(
            normalizePersonName(entry.title),
          )
        )
          continue;
        entry.title = full;
      } catch {
        continue;
      }
    }
    entries.push(entry);
  }
  return entries;
}

async function main() {
  const original = JSON.parse(await readFile(file, "utf8"));
  timelineSchema.parse(original);
  const selected = Object.values(sources);
  const batch = await Promise.allSettled(selected.map(collect));
  const entries = batch.flatMap((result, index) => {
    const source = selected[index];
    if (result.status === "rejected") {
      console.warn(
        "::warning::Unavailable news source " + source.name + " " + source.url,
      );
      return [];
    }
    console.log(source.name, result.value.length);
    return result.value;
  });
  if (!batch.some((b) => b.status === "fulfilled"))
    throw Error("No available sources");
  const key = process.env.VESTI_EDITOR_KEY;
  if (!key && process.env.VESTI_CAN_PUBLISH === "true")
    throw Error("Missing credentials for dashboard topic rules");
  const classify = key
    ? compileTopics((await askEditor("topics", [], key, fetch)).decision)
    : matchTopic;
  const skipped =
    key && entries.length ? await rejectionCache(key) : new Set<string>();
  const eligible = entries.filter(
    (e) =>
      e.social ||
      !skipped.has(fingerprint(e)) ||
      emergencyCoverage(e) === "standard",
  );
  const standard = addNews(original, eligible, 0, classify);
  const review = addNews(
    standard.data,
    eligible.sort((a, b) =>
      (b.date + (b.time ?? "")).localeCompare(a.date + (a.time ?? "")),
    ),
    key ? Math.max(0, 30 - standard.added.length) : 0,
    classify,
  );
  const baseline = review.data;
  const added = [...standard.added, ...review.added],
    attached = [...standard.attached, ...review.attached];
  console.log(
    "Review candidates",
    review.added.length,
    "cached exclusions",
    entries.length - eligible.length,
  );
  console.log(attached.length + " additional sources");
  if (added.length > 30)
    throw Error("Unexpected volume. Review the sources before publishing.");
  for (const entry of [...added, ...attached]) {
    const source = selected.find(
      (s) => s.name === entry.name && articleURL(entry.url, s),
    );
    if (!source) throw Error("Source mismatch");
    console.log(
      JSON.stringify([
        entry.name,
        entry.date,
        entry.time,
        entry.title,
        entry.url,
      ]),
    );
  }
  const {
    data: retained,
    removed,
    marked,
    cutoff,
  } = cleanArchive(baseline, now);
  console.log("Retention", JSON.stringify({ removed, marked, cutoff }));
  const rejected: Candidate[] = [];
  const health: EditorialHealth = { editor: "idle" };
  const hourly = await editNews(
    retained,
    added,
    key,
    fetch,
    now,
    rejected,
    health,
  );
  const unavailable = batch.filter((r) => r.status === "rejected").length;
  console.log(
    "Editorial status",
    health.editor,
    "unavailable sources",
    unavailable,
  );
  if (process.env.GITHUB_OUTPUT)
    await appendFile(
      process.env.GITHUB_OUTPUT,
      "editor=" + health.editor + "\nunavailable=" + unavailable + "\n",
    );
  if (
    key &&
    rejected.length &&
    process.argv.includes("--write") &&
    process.env.VESTI_CAN_PUBLISH === "true"
  )
    await rejectionCache(key, rejected);
  const morning = process.env.VESTI_RECONCILE === "true";
  const data =
    morning || added.length || attached.length
      ? await reconcileNews(
          hourly,
          now,
          key,
          fetch,
          morning
            ? undefined
            : new Set([...added, ...attached].map((e) => e.url)),
          new Map(added.map((e) => [e.url, e.description || e.excerpt || ""])),
        )
      : hourly;
  if (
    key &&
    process.argv.includes("--write") &&
    process.env.VESTI_CAN_PUBLISH === "true"
  ) {
    const usage = await summarizeNews(data, entries, key, fetch, {
      now,
      added,
      attached,
      download: (url, source) => download(url, source, true),
    });
    if (process.env.GITHUB_STEP_SUMMARY) {
      const {
        requests = 0,
        selected = 0,
        atLeast400 = 0,
        measuredNeurons = 0,
        dailyRemaining,
        excerpt = 0,
      } = usage;
      await appendFile(
        process.env.GITHUB_STEP_SUMMARY,
        [
          "### News summaries",
          "Requests: " +
            requests +
            " · Selected: " +
            selected +
            " · At least 400 characters: " +
            atLeast400 +
            " · Source leads: " +
            excerpt,
          "Reported neurons this run: " +
            measuredNeurons.toFixed(2) +
            " · Summary budget remaining (UTC day): " +
            (dailyRemaining ?? "unavailable"),
          "Requests without usage data: " + (requests - (usage.metered ?? 0)),
          "",
        ].join("\n\n"),
      );
    }
  }
  const delta =
    Object.values(hourly).flat().length -
    Object.values(timelineSchema.parse(original)).flat().length +
    removed;
  console.log(delta + " new stories");
  if (
    process.argv.includes("--write") &&
    JSON.stringify(data) !== JSON.stringify(original)
  ) {
    const sorted = Object.fromEntries(
      Object.keys(data)
        .sort()
        .reverse()
        .map((key) => [key, data[key]]),
    );
    await writeFile(file, JSON.stringify(sorted, null, 2) + "\n");
  }
}
void main();
