import { z } from "zod";
import { localClock, storyId } from "../src/lib/news";
import {
  timelineSchema,
  type Timeline,
  type Report,
} from "../src/lib/timeline-model";
import {
  compatibleActions,
  conflictingClaims,
  matchingHeadline,
  sameQuoteExcerpt,
  articleSlug,
  assemblyFight,
  sameFight,
  speakerIndex,
  words,
} from "./news-publisher";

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

export function combine(
  from: EventRow,
  to: EventRow,
  score: number,
  published = false,
  resolve = speakerIndex([from.report.headline, to.report.headline]),
) {
  const a = from.report,
    b = to.report;
  if (
    score < minimum ||
    a === b ||
    protectedStory(a) ||
    affinity(a.headline, b.headline) === 0 ||
    conflictingClaims(a.headline, b.headline, resolve) ||
    (!compatibleActions(a.headline, b.headline, true) &&
      !matchingHeadline(a.headline, b.headline, resolve, true))
  )
    return false;
  if (a.historical) b.historical = true;
  if (published) {
    const ids = new Set([
      ...(b.mergedIds ?? []),
      storyId(from.date, a.headline),
      ...(a.mergedIds ?? []),
    ]);
    ids.delete(storyId(to.date, b.headline));
    if (ids.size) b.mergedIds = [...ids];
  }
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
  path: "budget" | "summary" | "edit" | "reconcile" | "rejections" | "topics",
  input: unknown[][],
  key: string,
  send: typeof fetch,
  critical = false,
) {
  const response = await send(
    "https://pnd-vesti-editor.almostlogical-stefan.workers.dev/" + path,
    {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + key,
        ...(critical && path === "edit" ? { "X-Vesti-Critical": "1" } : {}),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(
        path === "rejections" || path === "budget"
          ? 5000
          : path === "summary"
            ? 10000
            : 45000,
      ),
    },
  );
  if ([400, 401, 403, 413, 429].includes(response.status))
    throw new EditorRefusal("Editor declined " + response.status);
  if (!response.ok) throw Error("Editor unavailable");
  const { decision, usage, remaining } = await response.json();
  return {
    decision: typeof decision === "string" ? JSON.parse(decision) : decision,
    neurons: Number(usage?.neurons) || undefined,
    remaining: Number.isFinite(remaining) ? (remaining as number) : undefined,
  };
}

const pairs = z.strictObject({
  pairs: z
    .array(z.tuple([z.int().nonnegative(), z.int().nonnegative(), confidence]))
    .max(60),
});

// Run before the optional model pass so a refusal cannot undo exact matches.
function collapseClaims(
  input: Timeline,
  now: Date,
  isNew: (row: EventRow) => boolean,
) {
  const data = structuredClone(input);
  const recent = recentEvents(data, now).sort(
    (a, b) => Number(isNew(a)) - Number(isNew(b)),
  );
  const resolve = speakerIndex(recent.map((e) => e.report.headline));
  let changed = false;
  const kept: EventRow[] = [];
  const fights = new Map(recent.map((e) => [e, assemblyFight(e.report)]));
  for (const row of recent) {
    const { report, date } = row;
    if (protectedStory(report)) continue;
    const match = kept.find(
      (e) =>
        matchingHeadline(e.report.headline, report.headline, resolve, true) ||
        (date === e.date &&
          (sameFight(fights.get(e), fights.get(row)) ||
            sameQuoteExcerpt(e.report.headline, report.headline, resolve))),
    );
    if (match && combine(row, match, 100, !isNew(row), resolve)) {
      changed = true;
      data[date] = data[date].filter((r) => r !== report);
      if (!data[date].length) delete data[date];
    } else kept.push(row);
  }
  return changed ? data : input;
}

export async function reconcileNews(
  baseline: Timeline,
  now: Date,
  key?: string,
  send = fetch,
  freshUrls?: Set<string>,
  descriptions = new Map<string, string>(),
) {
  const isNew = (row: EventRow) => descriptions.has(row.report.sources[0].url);
  baseline = collapseClaims(baseline, now, isNew);
  if (!key) return baseline;
  try {
    const data = structuredClone(baseline);
    const recent = recentEvents(data, now);
    if (recent.length < 2 || recent.every((e) => protectedStory(e.report)))
      return baseline;
    // The regular scan only sends likely pairs involving a new source. The
    // morning pass may compare all recent rows, including dissimilar wording.
    const tokens = recent.map((e) => words(e.report.headline));
    // Use context to nominate a pair for review, never as a merge decision.
    const context = recent.map(({ report }) => {
      const detail =
        descriptions.get(report.sources[0].url) || report.summary || "";
      const text = [detail.slice(0, 240), articleSlug(report).slice(0, 120)]
        .filter(Boolean)
        .join(" | ");
      return { text, terms: words(text) };
    });
    const extra = new Map<EventRow, string>();
    function supported(i: number, j: number) {
      const hits = [...tokens[i]].filter(
        (t) => tokens[j].has(t) || context[j].terms.has(t),
      ).length;
      return hits >= 4 && hits >= tokens[i].size * 0.65;
    }
    const resolve = speakerIndex(recent.map((e) => e.report.headline));
    const eligible = new Map<EventRow, Set<EventRow>>();
    const scores = new Map<EventRow, number>();
    for (const [i, left] of recent.entries()) {
      if (freshUrls && !left.report.sources.some((s) => freshUrls.has(s.url)))
        continue;
      for (const [j, right] of recent.entries()) {
        if (i === j || (!freshUrls && j < i)) continue;
        const common = [...tokens[i]].filter((t) => tokens[j].has(t)).length;
        if (freshUrls) {
          const close =
            common >= 3 &&
            common >= Math.min(tokens[i].size, tokens[j].size) * 0.5;
          if (!close && (common < 2 || !(supported(i, j) || supported(j, i))))
            continue;
          if (
            conflictingClaims(
              left.report.headline,
              right.report.headline,
              resolve,
            ) ||
            !compatibleActions(
              left.report.headline,
              right.report.headline,
              true,
            )
          )
            continue;
          if (!close) {
            extra.set(left, context[i].text);
            extra.set(right, context[j].text);
          }
        }
        for (const [a, b] of [
          [left, right],
          [right, left],
        ]) {
          scores.set(a, Math.max(scores.get(a) ?? 0, common));
          if (freshUrls) {
            if (!eligible.has(a)) eligible.set(a, new Set());
            eligible.get(a)!.add(b);
          }
        }
      }
    }
    const ranked = recent
      .filter((row) => scores.has(row))
      .sort((a, b) => scores.get(b)! - scores.get(a)!);
    const batch: EventRow[] = [];
    const input: unknown[][] = [];
    for (const row of ranked) {
      const item = contextRow(row, batch.length);
      const detail = extra.get(row);
      if (detail) item.push(detail);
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
      // Keep curated stories first, then published IDs, then the earlier edition.
      if (
        protectedStory(from.report) ||
        (!protectedStory(to.report) &&
          (isNew(from) !== isNew(to) ? isNew(to) : stamp(from) < stamp(to)))
      )
        [from, to] = [to, from];
      if (
        removed.has(from.report) ||
        removed.has(to.report) ||
        targets.has(from.report)
      )
        continue;
      if (freshUrls && !eligible.get(from)?.has(to)) continue;
      if (combine(from, to, score, !isNew(from), resolve)) {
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
      "News reconciliation",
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
