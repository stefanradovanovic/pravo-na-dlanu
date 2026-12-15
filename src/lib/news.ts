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

export function related(story: Story, all: Story[]) {
  const words = new Set(
    normalizePersonName(story.headline)
      .split(" ")
      .filter(
        (w) =>
          w.length >= 5 &&
          !/^(objav|nakon|protiv|zbog|srbij|gradan|tokom|izvest|predsednik|prijav|tuzil|skupst|minist|vlada|odluk|izbor|student|ispitu|glasaj|uticaj|vucic\b|vucic[au]\b)/.test(
            w,
          ),
      )
      .map((w) => w.replace(/(ama|ima|om|[aeiu])$/, "").slice(0, 8)),
  );
  return all
    .filter((s) => s.id !== story.id)
    .map((s) => {
      const matches = new Set(
        normalizePersonName(s.headline)
          .split(" ")
          .map((w) => w.replace(/(ama|ima|om|[aeiu])$/, "").slice(0, 8))
          .filter((w) => words.has(w)),
      );
      return {
        story: s,
        score:
          matches.size * 4 +
          s.topics.filter((t) => story.topics.includes(t)).length,
      };
    })
    .filter((x) => x.score >= 4)
    .sort((a, b) => b.score - a.score)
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
export function ago(minutes: number) {
  if (minutes === 0) return "управо сада";
  return minutes < 60
    ? "пре " + minutes + " мин."
    : "пре " + Math.floor(minutes / 60) + " ч.";
}
