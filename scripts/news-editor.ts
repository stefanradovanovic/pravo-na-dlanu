import { z } from "zod";
import type { Candidate } from "./news-publisher";
import {
  askEditor,
  affinity,
  recentEvents,
  combine,
  contextRow,
  confidence,
  type EventRow,
} from "./news-events";
import {
  type Timeline,
  type Report,
  timelineSchema,
} from "../src/lib/timeline-model";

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

export async function editNews(
  baseline: Timeline,
  added: Candidate[],
  key?: string,
  send = fetch,
  now = new Date(),
) {
  if (!added.length || !key) return baseline;
  try {
    const data = structuredClone(baseline);
    const fresh = added.map((item) =>
      data[item.date].find((x) => x.sources[0].url === item.url)!,
    );
    const previous: EventRow[] = [];
    const input: unknown[][] = [];
    function append(row: unknown[]) {
      if (Buffer.byteLength(JSON.stringify([...input, row])) > maxBytes)
        return false;
      input.push(row);
      return true;
    }
    for (const [i, x] of added.entries()) {
      const row = [i, x.date + " " + (x.time ?? ""), x.name, fresh[i].headline];
      if (x.excerpt && append([...row, x.excerpt])) continue;
      if (!append(row)) break;
    }
    const count = input.length;
    const candidates = recentEvents(data, now)
      .filter((e) => !fresh.includes(e.report))
      .reverse();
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
    const { decision, neurons } = await askEditor("edit", input, key, send);
    const { rows, historical } = decisionSchema.parse(decision);
    const actions = new Map(rows.map(([id, target]) => [id, target]));
    if (actions.size !== rows.length || rows.some(([id]) => id >= count))
      throw Error("Invalid decisions");
    for (const id of historical) {
      if (id >= count) throw Error("Invalid historical ID");
      fresh[id].historical = true;
    }
    const removed = new Set<Report>();
    let merged = 0,
      excerpts = 0;
    for (const [id, target, excerpt, score] of rows) {
      const entry = added[id],
        report = fresh[id];
      if (target === "drop") {
        if (!entry.social && !report.historical && report.sources.length === 1)
          removed.add(report);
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
          entry.social ||
          !combine({ date: entry.date, report }, dest, score ?? 0)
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
    console.log(
      "AI editor",
      JSON.stringify({
        count,
        decisions: rows.length,
        merged,
        historical: historical.length,
        excluded: removed.size - merged,
        excerpts,
        neurons,
      }),
    );
    return data;
  } catch {
    console.warn(
      "::warning::AI editor unavailable or invalid. Using validated headlines only.",
    );
    return baseline;
  }
}
