import { reviewPriority, type NewsUsage } from "./news-editor";
import { load } from "cheerio";
import { normalizePersonName } from "../src/lib/search";
import { sources } from "./news-sources";
import type { Timeline, Report } from "../src/lib/timeline-model";
import {
  affinity,
  askEditor,
  EditorRefusal,
  protectedStory,
  recentEvents,
} from "./news-events";
import {
  articleURL,
  cyrillic,
  type Source,
  type Candidate,
} from "./news-publisher";

const sentences = new Intl.Segmenter("sr", { granularity: "sentence" });

function validSummary(choices: unknown, parts: string[], headline: string) {
  if (
    !Array.isArray(choices) ||
    choices.length < 2 ||
    choices.length > 5 ||
    !choices.every((n) => Number.isInteger(n) && n >= 1 && n <= parts.length)
  )
    return;
  const selected = choices.toSorted((x, y) => x - y).map((n) => parts[n - 1]);
  if (new Set(selected).size !== selected.length) return;
  while (selected.length >= 2) {
    const summary = selected.join(" ");
    if (summary.length <= 800 && affinity(headline, summary) >= 2)
      return summary;
    selected.pop();
  }
}

type Scan = {
  budget?: NewsUsage;
  now: Date;
  added: Candidate[];
  attached: Candidate[];
  download: (url: string, source: Source) => Promise<string>;
};

function lines(text: string) {
  return Array.from(sentences.segment(text.slice(0, 3400)), ({ segment }) =>
    segment.trim(),
  ).filter(
    (line) =>
      line.length >= 25 &&
      line.length <= 320 &&
      /^[А-ЯЉЊЂЋЏЈ][А-Яа-яЉЊЂЋЏЈљњђћџј0-9 „”"’(),.%:–—-]+\.$/u.test(line) &&
      !/\.{2}|(?:^|\s)(?:прочитајте|пратите нас|оглас|промоција|реклама|поделите|коментари читалаца)(?:\s|[.:])/iu.test(
        line,
      ),
  );
}

// Only a complete lead can stand alone. Don't promote a subordinate
// sentence or an out-of-context quotation when the editor is unavailable.
function usableLead(text: string, headline: string) {
  const lead = sentences.segment(text).containing(0)?.segment.trim();
  if (
    !lead ||
    lead.length < 50 ||
    lead.split(/\s+/).length > 45 ||
    !lines(lead).length ||
    affinity(headline, lead) < 2 ||
    normalizePersonName(headline).includes(normalizePersonName(lead)) ||
    /^(?:Он|Она|Они|Оно|То|Такође|Међутим|Истовремено|Како се додаје|Како је навео|Према његовим|Како је рекао)(?:,| )/u.test(
      lead,
    )
  )
    return;
  return lead;
}

export async function investigationContext(
  entry: Candidate,
  download: () => Promise<string>,
) {
  if ((entry.summaryText?.length ?? 0) >= 480) return;
  try {
    const texts = articleTexts(await download());
    for (const text of texts)
      if (
        text.length >
        (entry.summaryText?.length ?? entry.description?.length ?? 0)
      )
        entry.summaryText = text;
  } catch {
    console.warn("Using feed context for investigation", entry.url);
  }
}

function articleTexts(html: string) {
  const $ = load(html);
  $(
    "script,style,aside,nav,footer,figure,form,blockquote,iframe,article article,[hidden],.related,.comments,.ad",
  ).remove();
  const metadata = [
    $('meta[property="og:description"]').attr("content"),
    $('meta[name="description"]').attr("content"),
  ];
  const scope = $("article").first();
  const paragraphs = (scope.length ? scope : $("body"))
    .find(
      scope.length
        ? "p"
        : '[itemprop="articleBody"] p, .entry-content p, .single-news-content-wrapper p, .story-wrapper p, .post-intro-content p, .content.text-dark p, .single-post .elementor-widget-text-editor p',
    )
    .slice(0, 12)
    .map((_, p) => $(p).text())
    .get();
  // Keep adjacent article paragraphs together, without repeating the metadata lead.
  return [...metadata, paragraphs.join(" ")]
    .filter((s): s is string => !!s)
    .map((s) => cyrillic(s.replace(/\s+/g, " ").trim()).slice(0, 3400));
}

export async function summarizeNews(
  data: Timeline,
  entries: Candidate[],
  key: string,
  send = fetch,
  scan?: Scan,
) {
  const deadline = Date.now() + 60000;
  const rss = new Map(entries.filter((e) => !e.social).map((e) => [e.url, e]));
  const added = new Set((scan?.added ?? entries).map((e) => e.url));
  const fresh = new Set([
    ...added,
    ...(scan?.attached ?? []).map((e) => e.url),
  ]);
  const stats: Record<string, number> = {};
  const count = (reason: string) => {
    stats[reason] = (stats[reason] ?? 0) + 1;
  };
  let retries = 0;
  let stopped = scan?.budget?.summaryRemaining === 0,
    downloads = 0;
  const recent = scan
    ? recentEvents(data, scan.now).reverse()
    : Object.entries(data).flatMap(([date, reports]) =>
        reports.map((report) => ({ date, report })),
      );
  const priority = (r: Report) => r.sources.some((s) => fresh.has(s.url));
  // Rotate retries so unavailable pages cannot monopolize the fetch limit.
  const missing = recent.filter(
    ({ report: r }) =>
      !protectedStory(r) &&
      (!r.summary || (r.summary.length < 400 && added.has(r.sources[0].url))) &&
      (scan || priority(r)),
  );
  const offset =
    scan && missing.length
      ? Math.floor(+scan.now / 1800000) % missing.length
      : 0;
  const rank = (r: Report) => {
    const entry = rss.get(r.sources[0].url);
    return entry && priority(r) ? reviewPriority(entry) : 4;
  };
  const queue = [...missing.slice(offset), ...missing.slice(0, offset)].sort(
    (a, b) =>
      Number(priority(b.report)) - Number(priority(a.report)) ||
      rank(a.report) - rank(b.report),
  );
  for (const { report } of queue) {
    if (!priority(report) && ++retries > 16) {
      count("retryDeferred");
      continue;
    }
    const { headline } = report;
    let best: { name: string; parts: string[]; primary: boolean } | undefined;
    let fallback = report.summary;
    let reason = "noSourceText";
    const enough = () =>
      best && best.parts.length >= 3 && best.parts.join(" ").length >= 400;
    const consider = (name: string, text: string, primary: boolean) => {
      const parts = [...new Set(lines(text))].slice(0, 18);
      const lead = usableLead(text, headline);
      if (!lead)
        reason =
          affinity(headline, text) < 2
            ? "lowOverlap"
            : !parts.length
              ? "noCompleteSentence"
              : "unsuitableLead";
      if (lead) fallback ??= name + " — " + lead;
      if (
        parts.length >= 2 &&
        affinity(headline, parts.join(" ")) >= 2 &&
        (!best ||
          (parts.length >= 3 && best.parts.length < 3) ||
          (Math.min(3, parts.length) === Math.min(3, best.parts.length) &&
            parts.join(" ").length > best.parts.join(" ").length))
      )
        best = { name, parts, primary };
    };
    for (const [i, source] of report.sources.entries()) {
      const e = rss.get(source.url);
      if (!e) continue;
      if (e.excerpt) consider(e.name, e.excerpt, i === 0);
      const text = e.summaryText || e.description;
      if (text) consider(e.name, text, i === 0);
    }
    if (
      scan &&
      (!fallback || (!stopped && added.has(report.sources[0].url))) &&
      !enough() &&
      !(stopped && best)
    ) {
      for (const [i, link] of report.sources.entries()) {
        if (downloads >= 16 || Date.now() >= deadline) {
          count("deferred");
          break;
        }
        const source = Object.values(sources).find(
          (s) =>
            s.name === link.label.split(" — ")[0] && articleURL(link.url, s),
        );
        if (!source || source.format === "students") {
          count("unapprovedSource");
          continue;
        }
        downloads++;
        try {
          const html = await scan.download(link.url, source);
          for (const text of articleTexts(html))
            consider(source.name, text, i === 0);
          if (enough() || (stopped && fallback)) break;
        } catch {
          count("downloadFailed");
        }
      }
    }
    if (fallback) report.summary = fallback;
    // Keep full article input for summaries. Spend less on background retries
    // once the day is busy, retaining verified leads for the other reports.
    const mode = scan?.budget?.mode ?? "normal";
    const funded =
      mode === "normal" ||
      (mode === "reduced" && priority(report)) ||
      (mode === "priority" && rank(report) <= 1);
    if (best && funded && !stopped && Date.now() < deadline) {
      const { name, parts, primary } = best;
      try {
        count("requests");
        const { decision, neurons, remaining } = await askEditor(
          "summary",
          [[headline, parts.map((line, i) => [i + 1, line])]],
          key,
          send,
        );
        if (neurons !== undefined) {
          count("metered");
          stats.measuredNeurons = (stats.measuredNeurons ?? 0) + neurons;
        } else count("unmetered");
        if (remaining !== undefined) stats.dailyRemaining = remaining;
        else delete stats.dailyRemaining;
        const summary = validSummary(decision?.sentences, parts, headline);
        if (
          summary &&
          summary.length > (fallback?.length ?? 0) &&
          (primary || summary.length + name.length + 3 <= 800)
        ) {
          report.summary = primary ? summary : name + " — " + summary;
          count("selected");
          if (summary.length >= 400) count("atLeast400");
          continue;
        }
        count(summary ? "keptLead" : "invalidSelection");
      } catch (error) {
        delete stats.dailyRemaining;
        stopped = !(error instanceof SyntaxError);
        count(
          error instanceof EditorRefusal ? error.message : "editorUnavailable",
        );
      }
    } else if (best) count("editorSkipped");
    count(fallback ? "excerpt" : best ? "noSelection" : reason);
  }
  console.log(
    "News summaries",
    JSON.stringify({ checked: queue.length, downloads, ...stats }),
  );
  return stats;
}
