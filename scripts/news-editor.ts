import { z } from "zod";
import { type Candidate, words, compatibleActions } from "./news-publisher";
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
      ]),
    )
    .max(30),
});
const endpoint =
  "https://pnd-vesti-editor.almostlogical-stefan.workers.dev/edit";
const maxBytes = 9000;

function overlap(a: string, b: string) {
  const tokens = words(a);
  return [...words(b)].filter((w) => tokens.has(w)).length;
}

export async function editNews(
  baseline: Timeline,
  added: Candidate[],
  key?: string,
  send = fetch,
) {
  if (!added.length || !key) return baseline;
  try {
    const data = structuredClone(baseline);
    const fresh = added.map((item) =>
      data[item.date].find((x) => x.sources[0].url === item.url)!,
    );
    const previous: { date: string; report: Report }[] = [];
    const input: unknown[][] = [];
    function append(row: unknown[]) {
      if (Buffer.byteLength(JSON.stringify([...input, row])) > maxBytes)
        return false;
      input.push(row);
      return true;
    }
    for (const [i, x] of added.entries()) {
      const row = [i, x.date, x.name, fresh[i].headline];
      if (x.excerpt && append([...row, x.excerpt])) continue;
      if (!append(row)) break;
    }
    const count = input.length;
    for (const date of new Set(added.map((x) => x.date))) {
      for (const report of data[date].toReversed()) {
        if (
          previous.length >= 10 ||
          !report.automatic ||
          fresh.includes(report) ||
          !fresh
            .slice(0, count)
            .some((r) => overlap(r.headline, report.headline) > 0)
        )
          continue;
        if (append([-1 - previous.length, date, "published", report.headline]))
          previous.push({ date, report });
      }
    }
    const response = await send(endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) throw Error("Editor unavailable");
    const { decision, usage } = await response.json();
    const { rows, historical } = decisionSchema.parse(
      typeof decision === "string" ? JSON.parse(decision) : decision,
    );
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
    for (const [id, target, excerpt] of rows) {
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
          dest.date !== entry.date ||
          entry.social ||
          !compatibleActions(dest.report.headline, report.headline) ||
          overlap(dest.report.headline, report.headline) < 2
        )
          continue;
        if (report.historical) dest.report.historical = true;
        for (const link of report.sources) {
          if (!dest.report.sources.some((s) => s.url === link.url))
            dest.report.sources.push(link);
        }
        removed.add(report);
        merged++;
      } else if (
        excerpt &&
        entry.excerpt &&
        overlap(report.headline, entry.excerpt) >= 2 &&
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
        neurons: Number(usage?.neurons) || undefined,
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
