import { z } from "zod";
import { localClock } from "../src/lib/news";
import {
  timelineSchema,
  type Timeline,
  type Report,
} from "../src/lib/timeline-model";
import { compatibleActions, words } from "./news-publisher";

export type EventRow = { date: string; report: Report };
export const confidence = z.int().min(0).max(100);
const minimum = 95;

export function protectedStory(r: Report) {
  return (
    !r.automatic ||
    r.sources.some(
      (s) =>
        s.url.startsWith("https://studenti.org.rs/") ||
        s.label.startsWith("Студентска листа —"),
    )
  );
}

export function recentEvents(data: Timeline, now: Date) {
  const start = localClock(new Date(+now - 48 * 3600000)),
    end = localClock(now);
  const rows: EventRow[] = [];
  for (const [date, reports] of Object.entries(data)) {
    if (date < start.date || date > end.date) continue;
    for (const report of reports) {
      const time = report.reportedAt;
      if (date === start.date && (!time || time < start.time)) continue;
      if (date === end.date && time && time > end.time) continue;
      rows.push({ date, report });
    }
  }
  return rows.sort((a, b) => stamp(a).localeCompare(stamp(b)));
}
function stamp(e: EventRow) {
  return e.date + " " + (e.report.reportedAt ?? "");
}

export function contextRow(e: EventRow, id: number) {
  return [
    id,
    stamp(e),
    protectedStory(e.report) ? "curated" : "published",
    e.report.headline,
  ];
}

export function affinity(a: string, b: string) {
  const tokens = words(a);
  return [...words(b)].filter((t) => tokens.has(t)).length;
}

export function combine(from: EventRow, to: EventRow, score: number) {
  const a = from.report,
    b = to.report;
  if (
    score < minimum ||
    a === b ||
    protectedStory(a) ||
    !compatibleActions(a.headline, b.headline, true)
  )
    return false;
  if (a.historical) b.historical = true;
  for (const [index, s] of a.sources.entries()) {
    if (b.sources.some((other) => other.url === s.url)) continue;
    // The first source owns the time shown on an automatic story.
    b.sources.push(
      index === 0
        ? {
            ...s,
            reportedDate: from.date,
            ...(a.reportedAt ? { reportedAt: a.reportedAt } : {}),
          }
        : s,
    );
  }
  return true;
}

export class EditorRefusal extends Error {}

export async function askEditor(
  path: "summary" | "edit" | "reconcile" | "rejections" | "topics",
  input: unknown[][],
  key: string,
  send: typeof fetch,
) {
  const response = await send(
    "https://pnd-vesti-editor.almostlogical-stefan.workers.dev/" + path,
    {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(
        path === "rejections" ? 5000 : path === "summary" ? 10000 : 45000,
      ),
    },
  );
  if ([400, 401, 403, 413, 429].includes(response.status))
    throw new EditorRefusal("Editor declined " + response.status);
  if (!response.ok) throw Error("Editor unavailable");
  const { decision, usage } = await response.json();
  return {
    decision: typeof decision === "string" ? JSON.parse(decision) : decision,
    neurons: Number(usage?.neurons) || undefined,
  };
}

const pairs = z.strictObject({
  pairs: z
    .array(z.tuple([z.int().nonnegative(), z.int().nonnegative(), confidence]))
    .max(60),
});

export async function reconcileNews(
  baseline: Timeline,
  now: Date,
  key?: string,
  send = fetch,
) {
  if (!key) return baseline;
  try {
    const data = structuredClone(baseline);
    const recent = recentEvents(data, now);
    if (recent.length < 2 || recent.every((e) => protectedStory(e.report)))
      return baseline;
    // Prefer likely pairs in busy windows, but allow unrelated vocabulary.
    const tokens = recent.map((e) => words(e.report.headline));
    const ranked = recent
      .map((row, i) => ({
        row,
        score: Math.max(
          0,
          ...tokens.map((set, j) =>
            i === j ? 0 : [...set].filter((t) => tokens[i].has(t)).length,
          ),
        ),
      }))
      .sort((a, b) => b.score - a.score);
    const batch: EventRow[] = [];
    const input: unknown[][] = [];
    for (const { row } of ranked) {
      const item = contextRow(row, batch.length);
      if (Buffer.byteLength(JSON.stringify([...input, item])) > 16000) break;
      batch.push(row);
      input.push(item);
    }
    if (batch.length < 2 || batch.every((e) => protectedStory(e.report)))
      return baseline;
    const { decision, neurons } = await askEditor(
      "reconcile",
      input,
      key,
      send,
    );
    const { pairs: matches } = pairs.parse(decision);
    const removed = new Set<Report>(),
      targets = new Set<Report>();
    for (const [left, right, score] of matches) {
      if (!batch[left] || !batch[right] || left === right)
        throw Error("Unknown event");
      if (score < minimum) continue;
      let from = batch[left],
        to = batch[right];
      // Always prefer the curated entry, otherwise retain the earlier edition.
      if (
        protectedStory(from.report) ||
        (!protectedStory(to.report) && stamp(from) < stamp(to))
      )
        [from, to] = [to, from];
      if (
        removed.has(from.report) ||
        removed.has(to.report) ||
        targets.has(from.report)
      )
        continue;
      if (combine(from, to, score)) {
        removed.add(from.report);
        targets.add(to.report);
      }
    }
    for (const date of new Set(batch.map((e) => e.date))) {
      data[date] = data[date].filter((r) => !removed.has(r));
      if (!data[date].length) delete data[date];
    }
    timelineSchema.parse(data);
    console.log(
      "Morning reconciliation",
      JSON.stringify({
        reviewed: batch.length,
        available: recent.length,
        merged: removed.size,
        neurons,
      }),
    );
    return data;
  } catch {
    console.warn(
      "::warning::Reconciliation unavailable or invalid. Keeping the hourly edition.",
    );
    return baseline;
  }
}
