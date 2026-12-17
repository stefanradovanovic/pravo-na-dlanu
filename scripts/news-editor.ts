import { createHash } from "node:crypto";
import { z } from "zod";
import {
  emergencyCoverage,
  speakerIndex,
  type Candidate,
} from "./news-publisher";
import {
  askEditor,
  EditorRefusal,
  affinity,
  recentEvents,
  combine,
  contextRow,
  confidence,
  type EventRow,
} from "./news-events";
import { type Timeline, timelineSchema } from "../src/lib/timeline-model";

const decisionSchema = z.strictObject({
  historical: z.array(z.int().nonnegative()).max(30).default([]),
  rows: z
    .array(
      z.tuple([
        z.int().nonnegative(),
        z.union([z.literal("keep"), z.literal("drop"), z.int()]),
        z.boolean(),
        confidence.optional(),
      ]),
    )
    .max(30),
});
const maxBytes = 9000;

function failureReason(error: unknown) {
  if (error instanceof EditorRefusal) return error.message;
  if (error instanceof z.ZodError) return "schema";
  if (error instanceof SyntaxError) return "malformed JSON";
  if (
    error instanceof Error &&
    [
      "Invalid decisions",
      "Invalid merge",
      "Invalid historical ID",
      "Editor unavailable",
    ].includes(error.message)
  )
    return error.message;
  return "request failure";
}

export type EditorialHealth = {
  editor: "idle" | "reviewed" | "partial" | "fallback";
};
export async function editNews(
  baseline: Timeline,
  added: Candidate[],
  key?: string,
  send = fetch,
  now = new Date(),
  rejected: Candidate[] = [],
  health: EditorialHealth = { editor: "idle" },
) {
  const pending = new Set(added.filter((x) => x.reviewOnly).map((x) => x.url));
  function fallback() {
    if (!pending.size) return baseline;
    const safe = structuredClone(baseline);
    for (const date of Object.keys(safe)) {
      safe[date] = safe[date].filter((r) => !pending.has(r.sources[0].url));
      if (!safe[date].length) delete safe[date];
    }
    return safe;
  }
  health.editor = added.length ? "fallback" : "idle";
  if (!added.length || !key) return fallback();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const data = structuredClone(baseline);
      const fresh = added.map((item) =>
        data[item.date].find((x) => x.sources[0].url === item.url)!,
      );
      const previous: EventRow[] = [];
      const input: unknown[][] = [];
      function append(row: unknown[], limit = maxBytes) {
        if (Buffer.byteLength(JSON.stringify([...input, row])) > limit)
          return false;
        input.push(row);
        return true;
      }
      for (const [i, x] of added.entries()) {
        const row = [
          i,
          x.date + " " + (x.time ?? ""),
          x.name,
          fresh[i].headline,
        ];
        const review = x.reviewOnly ? "review" : "standard";
        const detail =
          x.description && x.excerpt && x.description.startsWith(x.excerpt)
            ? x.description.slice(x.excerpt.length).trim() || null
            : (x.description ?? null);
        if (
          !append([...row, x.excerpt ?? null, review, detail], 7000) &&
          !append([...row, x.excerpt ?? null, review], 7000)
        )
          break;
      }
      const count = input.length;
      const candidates = recentEvents(data, now)
        .filter((e) => !fresh.includes(e.report))
        .reverse();
      const resolve = speakerIndex([
        ...fresh.map((r) => r.headline),
        ...candidates.map((e) => e.report.headline),
      ]);
      const rankedContext = candidates
        .map((e) => ({
          e,
          score: Math.max(
            0,
            ...fresh
              .slice(0, count)
              .map((r) => affinity(r.headline, e.report.headline)),
          ),
        }))
        .sort((a, b) => b.score - a.score);
      for (const { e } of rankedContext) {
        if (append(contextRow(e, -1 - previous.length))) previous.push(e);
      }
      // Retry with less published context if a large prompt produced invalid output.
      const batch = attempt ? input.slice(0, count + 4) : input;
      previous.length = batch.length - count;
      const { decision, neurons } = await askEditor("edit", batch, key, send);
      const { rows, historical } = decisionSchema.parse(decision);
      const actions = new Map(rows.map(([id, target]) => [id, target]));
      if (
        (!rows.length && !historical.length) ||
        actions.size !== rows.length ||
        rows.some(([id]) => id >= count)
      )
        throw Error("Invalid decisions");
      for (const id of historical) {
        if (id >= count) throw Error("Invalid historical ID");
        fresh[id].historical = true;
      }
      const removed = new Set(
        fresh.filter(
          (_, i) => added[i].reviewOnly && actions.get(i) !== "keep",
        ),
      );
      const drops: Candidate[] = [];
      let merged = 0,
        excerpts = 0;
      for (const [id, target, excerpt, score] of rows) {
        const entry = added[id],
          report = fresh[id];
        if (target === "drop") {
          if (!entry.reviewOnly && emergencyCoverage(entry) === "standard")
            continue;
          if (
            entry.reviewOnly ||
            (!entry.social && !report.historical && report.sources.length === 1)
          ) {
            removed.add(report);
            drops.push(entry);
          }
        } else if (typeof target === "number") {
          const dest =
            target < 0
              ? previous[-1 - target]
              : { date: added[target]?.date, report: fresh[target] };
          if (
            !dest ||
            target >= count ||
            id === target ||
            (target >= 0 && (actions.get(target) ?? "keep") !== "keep")
          )
            throw Error("Invalid merge");
          if (
            (target >= 0 && removed.has(dest.report)) ||
            entry.social ||
            !combine(
              { date: entry.date, report },
              dest,
              score ?? 0,
              false,
              resolve,
            )
          )
            continue;
          removed.add(report);
          merged++;
        } else if (
          excerpt &&
          entry.excerpt &&
          affinity(report.headline, entry.excerpt) >= 2 &&
          entry.excerpt !== report.headline
        ) {
          report.summary = entry.name + " — " + entry.excerpt;
          excerpts++;
        }
      }
      // Preserve the archive and use editorial order only to break ties among new stories.
      const ranked = [...new Set([...rows.map(([id]) => fresh[id]), ...fresh])];
      for (const date of new Set(added.map((x) => x.date))) {
        const items = data[date];
        data[date] = [
          ...items.filter((r) => !fresh.includes(r)),
          ...ranked.filter((r) => items.includes(r) && !removed.has(r)),
        ];
        if (!data[date].length) delete data[date];
      }
      timelineSchema.parse(data);
      rejected.push(...drops);
      health.editor =
        rows.length === added.length && removed.size === merged + drops.length
          ? "reviewed"
          : rows.length
            ? "partial"
            : "fallback";
      console.log(
        "AI editor",
        JSON.stringify({
          count,
          decisions: rows.length,
          merged,
          historical: historical.length,
          excluded: drops.length,
          deferred: removed.size - merged - drops.length,
          excerpts,
          neurons,
        }),
      );
      return data;
    } catch (error) {
      const reason = failureReason(error);
      console.warn(
        "Editorial review failed",
        JSON.stringify({ attempt: attempt + 1, reason }),
      );
      if (attempt || error instanceof EditorRefusal) break;
      console.warn("Invalid or unavailable editorial response. Retrying once.");
      if (send === fetch)
        await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  console.warn(
    "::warning::AI editor unavailable or invalid. Using validated headlines only.",
  );
  return fallback();
}

export function fingerprint(entry: Candidate) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        entry.date,
        entry.url,
        entry.title,
        entry.description ?? entry.excerpt,
      ]),
    )
    .digest("hex");
}

export async function rejectionCache(
  key: string,
  entries: Candidate[] = [],
  send = fetch,
) {
  try {
    const { decision } = await askEditor(
      "rejections",
      entries.map((e) => [fingerprint(e)]),
      key,
      send,
    );
    return new Set(
      z
        .array(z.string().regex(/^[a-f0-9]{64}$/))
        .max(1000)
        .parse(decision),
    );
  } catch {
    console.warn("::warning::News rejection cache unavailable");
    return new Set<string>();
  }
}
