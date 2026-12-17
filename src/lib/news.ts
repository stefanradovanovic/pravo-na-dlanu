import { normalizePersonName } from "./search";
import type { Report, Timeline } from "./timeline-model";

const rules = {
  Избори:
    /\b(rik|crta|odihr|glasanj|glasac|birac|izbor|kandidat|liste?\b|potpis|mandat|referendum|kampanj)/,
  Скупштина:
    /\b(skupstin|poslan|parlament|odbor|sednic[aeu] skup|predlog zakon)/,
  Влада: /\b(vlad[aeiu]\b|ministar|premijer|minist[ar]|macut|uredba|akciz)/,
  Правосуђе:
    /\b(sud|tuzil|vjt|ojt|jtok|pritvor|uhaps|optuz|prived|presud|zalb|istrag|krivic|policij|kazn|pomilovan|pravosud)/,
  Протести: /\b(protest|blokad|demonstr|okupljan|setnj|ulice|studen[ta].*skup)/,
};
export type Topic = keyof typeof rules;
export const topics = Object.keys(rules) as Topic[];
export type Story = Report & {
  date: string;
  id: string;
  topics: Topic[];
  search: string;
};

export function newsPreview(data: Timeline) {
  const count = 10;
  return {
    latest: latestReports(data, count),
    related: relatedById(stories(data), count),
  };
}

function latestReports(data: Timeline, count: number): Timeline {
  const latest: Timeline = {};
  for (const date of Object.keys(data).sort().reverse()) {
    if (count <= 0) break;
    latest[date] = data[date].slice(0, count);
    count -= latest[date].length;
  }
  return latest;
}

export function storyId(date: string, headline: string) {
  let hash = 2166136261;
  for (const c of headline) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return "vest-" + date + "-" + (hash >>> 0).toString(36);
}

export function stories(data: Timeline): Story[] {
  return Object.keys(data)
    .sort()
    .reverse()
    .flatMap((date) =>
      data[date].map((report) => {
        const id = storyId(date, report.headline);
        const search = normalizePersonName(
          [
            report.headline,
            report.summary,
            ...report.sources.map((s) => s.label),
          ].join(" "),
        );
        return {
          ...report,
          id,
          date,
          search,
          topics: topics.filter((topic) => rules[topic].test(search)),
        };
      }),
    );
}

function headlineTerms(headline: string) {
  return new Set(
    normalizePersonName(headline)
      .split(" ")
      .filter(
        (w) =>
          w.length >= 5 &&
          !/^(objav|nakon|protiv|zbog|srbij|gradan|tokom|izvest|predsednik|prijav|tuzil|skupst|minist|vlada|odluk|izbor|student|ispitu|glasaj|uticaj|vucic\b|vucic[au]\b|problem|danas|sutra|velik|gradonacelnik)/.test(
            w,
          ),
      )
      .map((w) => w.replace(/(ama|ima|om|[aeiu])$/, "")),
  );
}

// Build the disclosure indicators and their links together once per edition.
export function relatedById(all: Story[], limit = all.length) {
  const terms = all.map((story) => headlineTerms(story.headline));
  const byTerm = new Map<string, number[]>();
  terms.forEach((words, index) => {
    for (const word of words) {
      const indexes = byTerm.get(word);
      if (indexes) indexes.push(index);
      else byTerm.set(word, [index]);
    }
  });

  const result = new Map<string, Story[]>();
  // Index every candidate, but rank matches only for the displayed rows.
  all.slice(0, limit).forEach((story, index) => {
    const words = terms[index];
    if (words.size < 2) return;
    const counts = new Map<number, number>();
    for (const word of words) {
      for (const other of byTerm.get(word)!) {
        if (other !== index) counts.set(other, (counts.get(other) ?? 0) + 1);
      }
    }
    const matches = [];
    for (const [other, count] of counts) {
      if (count < 2) continue;
      // Require at least a fifth of the distinct terms across both headlines.
      const overlap = count / (words.size + terms[other].size - count);
      if (overlap < 0.2) continue;
      const sharedTopics = all[other].topics.filter((t) =>
        story.topics.includes(t),
      ).length;
      matches.push({ other, overlap, sharedTopics });
    }
    matches.sort(
      (a, b) =>
        b.overlap - a.overlap ||
        b.sharedTopics - a.sharedTopics ||
        a.other - b.other,
    );
    if (matches.length)
      result.set(
        story.id,
        matches.slice(0, 2).map(({ other }) => all[other]),
      );
  });
  return result;
}

const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Belgrade",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function localClock(now: Date) {
  const [date, time] = clock.format(now).split(" ");
  return { date, time };
}
export function newsDay({ date, time }: ReturnType<typeof localClock>) {
  if (time >= "06:00") return date;
  const previous = new Date(date);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0, 10);
}

export function inNewsDay(story: Story, day: string) {
  return (
    newsDay({
      date: story.date,
      time: story.reportedAt ?? story.estimatedEventTime ?? "06:00",
    }) === day
  );
}

export function isPinned(story: Story, pins: string[]) {
  return (
    pins.includes(story.id) ||
    !!story.mergedIds?.some((id) => pins.includes(id))
  );
}

function minute(value: string) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
export function age(
  story: Report & { date: string },
  now: ReturnType<typeof localClock>,
) {
  if (story.date !== now.date || !story.reportedAt) return;
  const elapsed = minute(now.time) - minute(story.reportedAt);
  if (elapsed >= 0) return elapsed;
}
