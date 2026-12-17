import { dailyUsage } from "./news-budget.mjs";
import { normalizePersonName } from "../src/lib/search";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  investigativeSource,
  publicSpending,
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
  reasons: z.record(z.string(), z.string().regex(/^[a-z-]{1,40}$/)).optional(),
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

// Only the optional review context is shortened. An excerpt can be selected
// for publication, so always send it verbatim and count it against this limit.
function reviewDetail(item: Candidate, headline: string) {
  const investigation = investigativeSource(item.name) || publicSpending(item);
  let text = (
    investigation ? item.summaryText || item.description : item.description
  )?.trim();
  if (!text) return null;
  for (const prefix of [item.excerpt, headline]) {
    if (prefix && text.startsWith(prefix))
      text = text.slice(prefix.length).trim();
  }
  const limit = (investigation ? 480 : 160) - (item.excerpt?.length ?? 0);
  if (!text || limit < 24) return null;
  if (text.length <= limit) return text;
  const end = text.lastIndexOf(" ", limit - 3);
  if (end < 1) return null;
  const lead = text.slice(0, end).trimEnd();
  return /[.!?]$/.test(lead) ? lead : lead + "...";
}

export type NewsUsage = ReturnType<typeof dailyUsage>;

export async function readUsage(
  key: string,
  send = fetch,
): Promise<NewsUsage | undefined> {
  try {
    const { decision } = await askEditor("budget", [], key, send);
    const amount = z.int().nonnegative();
    const { editing, summaries } = z
      .object({ editing: amount, summaries: amount })
      .parse(decision);
    return dailyUsage(editing, summaries);
  } catch {
    console.warn(
      "::warning::Could not read daily news usage. Worker reservations remain authoritative.",
    );
  }
}

export function reviewPriority(item: Candidate) {
  const title = normalizePersonName(item.title);
  if (
    emergencyCoverage(item) ||
    /\b(vanredn\w* stanj|evakuacij|zvanicn\w* rezultat\w* izbor|pad vlad|ostavk\w* premijer|raspusten\w* skupstin|proglasen\w* dan zalost)/.test(
      title,
    )
  )
    return 0;
  if (
    item.social ||
    /\b(izbor|korupc|protest|blokad|uzbunjivac|javn\w* nabav|ostavk|zloupotreb|pranje novca|optuznic|usvojen\w* zakon|ustavni sud)/.test(
      title,
    ) ||
    investigativeSource(item.name) ||
    publicSpending(item)
  )
    return 1;
  return item.reviewOnly ? 3 : 2;
}

// Standard reports can fall back to the local rules. A review-only report
// always needs an explicit decision, even when the daily reserve runs out.
export function reviewPlan(
  data: Timeline,
  entries: Candidate[],
  budget: NewsUsage,
) {
  const local = new Set(
    Object.values(data)
      .flat()
      .filter((r) => r.sources.length > 1)
      .map((r) => r.sources[0].url),
  );
  const review: Candidate[] = [],
    deferred: Candidate[] = [];
  for (const e of entries) {
    const rank = reviewPriority(e);
    if (
      !e.reviewOnly &&
      rank > 1 &&
      (local.has(e.url) || ["РИК", "ОДИХР"].includes(e.name))
    )
      continue;
    if (
      budget.mode === "local" ||
      (budget.routineRemaining === 0 && rank !== 0) ||
      (budget.mode === "priority" && rank > 1) ||
      (budget.mode === "reduced" && rank > 2)
    ) {
      if (e.reviewOnly) deferred.push(e);
      continue;
    }
    review.push(e);
  }
  return {
    review: review.sort((a, b) => reviewPriority(a) - reviewPriority(b)),
    deferred,
  };
}

export type EditorialHealth = {
  usage?: {
    requests: number;
    metered: number;
    neurons: number;
    decisions: number;
    candidates: number;
  };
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
  budget?: NewsUsage,
) {
  delete health.usage;
  health.editor = added.length ? "fallback" : "idle";
  if (!added.length || !key) return fallback(baseline, added);
  if (budget) {
    const plan = reviewPlan(baseline, added, budget);
    baseline = fallback(baseline, plan.deferred);
    console.log(
      "Local editorial selection",
      JSON.stringify({
        selected: plan.review.length,
        deferred: plan.deferred.length,
        local: added.length - plan.review.length - plan.deferred.length,
      }),
    );
    added = plan.review;
    if (!added.length) {
      health.editor = plan.deferred.length ? "partial" : "idle";
      return baseline;
    }
    if (plan.deferred.length) health.editor = "partial";
  }
  const usage = {
    requests: 0,
    metered: 0,
    neurons: 0,
    decisions: 0,
    candidates: added.length,
  };
  health.usage = usage;
  let data = baseline;
  let complete = health.editor !== "partial";
  // Only finished batches may serve as published merge targets.
  const pending = new Set(added.map((x) => x.url));
  for (let offset = 0; offset < added.length;) {
    let batch = added.slice(offset, offset + 10);
    // Keep routine rows out of a reserve request even when the normal slice
    // can no longer fit the Worker's conservative pre-inference reservation.
    if (
      budget &&
      budget.routineRemaining < 1000 &&
      reviewPriority(batch[0]) === 0
    )
      batch = batch.filter((e) => reviewPriority(e) === 0);
    const result = await editBatch(
      data,
      batch,
      key,
      send,
      now,
      rejected,
      pending,
      usage,
    );
    if (!result) {
      complete = false;
      data = fallback(data, added.slice(offset));
      break;
    }
    data = result.data;
    complete &&= result.complete;
    for (const item of added.slice(offset, offset + result.count))
      pending.delete(item.url);
    offset += result.count;
  }
  health.editor = complete
    ? "reviewed"
    : usage.decisions
      ? "partial"
      : "fallback";
  console.log("Editorial usage", JSON.stringify(usage));
  return data;
}

function fallback(baseline: Timeline, added: Candidate[]) {
  const pending = new Set(added.filter((x) => x.reviewOnly).map((x) => x.url));

  if (!pending.size) return baseline;
  const safe = structuredClone(baseline);
  for (const date of Object.keys(safe)) {
    safe[date] = safe[date].filter((r) => !pending.has(r.sources[0].url));
    if (!safe[date].length) delete safe[date];
  }
  return safe;
}

async function editBatch(
  baseline: Timeline,
  candidatesToReview: Candidate[],
  key: string,
  send: typeof fetch,
  now: Date,
  rejected: Candidate[],
  pending: Set<string>,
  usage: NonNullable<EditorialHealth["usage"]>,
) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const data = structuredClone(baseline);
      const reports = candidatesToReview.map((item) =>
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
      for (const [i, x] of candidatesToReview.entries()) {
        const row = [
          i,
          x.date + " " + (x.time ?? ""),
          x.name,
          reports[i].headline,
        ];
        const review = x.reviewOnly ? "review" : "standard";
        const detail = reviewDetail(x, reports[i].headline);
        if (!append([...row, x.excerpt ?? null, review, detail], 7000)) break;
      }
      const count = input.length;
      if (!count) throw Error("Invalid decisions");
      const added = candidatesToReview.slice(0, count);
      const fresh = reports.slice(0, count);
      const candidates = recentEvents(data, now)
        .filter((e) => !pending.has(e.report.sources[0].url))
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
            ...fresh.map((r) => affinity(r.headline, e.report.headline)),
          ),
        }))
        .sort((a, b) => b.score - a.score);
      // Keep a few close matches instead of filling every request with old news.
      for (const { e } of rankedContext.slice(0, 8)) {
        if (append(contextRow(e, -1 - previous.length))) previous.push(e);
      }
      // Retry with less published context if a large prompt produced invalid output.
      const batch = attempt ? input.slice(0, count + 4) : input;
      previous.length = batch.length - count;
      usage.requests++;
      const { decision, neurons } = await askEditor(
        "edit",
        batch,
        key,
        send,
        added.every((e) => reviewPriority(e) === 0),
      );
      if (neurons !== undefined) {
        usage.metered++;
        usage.neurons += neurons;
      }
      const { rows, historical, reasons } = decisionSchema.parse(decision);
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
          ...items.filter((r) => !pending.has(r.sources[0].url)),
          ...ranked.filter((r) => items.includes(r) && !removed.has(r)),
          ...items.filter(
            (r) => pending.has(r.sources[0].url) && !fresh.includes(r),
          ),
        ];
        if (!data[date].length) delete data[date];
      }
      timelineSchema.parse(data);
      for (const entry of drops) {
        console.log(
          "News rejection",
          JSON.stringify({
            source: entry.name,
            title: entry.title,
            url: entry.url,
            reason:
              reasons?.[candidatesToReview.indexOf(entry)] ?? "unspecified",
          }),
        );
      }
      rejected.push(...drops);
      usage.decisions += rows.length;
      const complete =
        rows.length === count && removed.size === merged + drops.length;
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
      return { data, count, complete };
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
  return undefined;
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
