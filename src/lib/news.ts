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

export function stories(data: Timeline): Story[] {
  return Object.keys(data)
    .sort()
    .reverse()
    .flatMap((date) =>
      data[date].map((report) => {
        let hash = 2166136261;
        for (const c of report.headline)
          hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
        const id = "vest-" + date + "-" + (hash >>> 0).toString(36);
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

export function related(story: Story, all: Story[]) {
  const words = headlineTerms(story.headline);
  if (words.size < 2) return [];
  return all
    .filter((s) => s.id !== story.id)
    .flatMap((s) => {
      const candidate = headlineTerms(s.headline);
      let matches = 0;
      for (const word of candidate) {
        if (words.has(word)) matches++;
      }
      if (matches < 2) return [];
      // Require at least a fifth of the distinct terms across both headlines.
      const overlap = matches / (words.size + candidate.size - matches);
      if (overlap < 0.2) return [];
      return [
        {
          story: s,
          overlap,
          sharedTopics: s.topics.filter((t) => story.topics.includes(t)).length,
        },
      ];
    })
    .sort((a, b) => b.overlap - a.overlap || b.sharedTopics - a.sharedTopics)
    .slice(0, 2)
    .map((x) => x.story);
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
