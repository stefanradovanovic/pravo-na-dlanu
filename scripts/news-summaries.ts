import type { Timeline } from "../src/lib/timeline-model";
import {
  affinity,
  askEditor,
  EditorRefusal,
  protectedStory,
} from "./news-events";
import type { Candidate } from "./news-publisher";

const sentences = new Intl.Segmenter("sr", { granularity: "sentence" });

function validSummary(choices: unknown, parts: string[], headline: string) {
  if (
    !Array.isArray(choices) ||
    choices.length < 2 ||
    choices.length > 4 ||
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

// Only publish summaries for surviving new reports, after all merges.
export async function summarizeNews(
  data: Timeline,
  added: Candidate[],
  key: string,
  send = fetch,
) {
  const deadline = Date.now() + 60000;
  let stopped = false;
  for (const entry of added) {
    const report = data[entry.date]?.find(
      (r) => r.sources[0].url === entry.url,
    );
    if (!report || protectedStory(report) || entry.social) continue;
    const { excerpt, summaryText: text, name } = entry;
    if (
      excerpt &&
      excerpt !== report.headline &&
      affinity(report.headline, excerpt) >= 2
    )
      report.summary ??= name + " — " + excerpt;
    if (
      stopped ||
      Date.now() >= deadline ||
      !text ||
      text.length < 160 ||
      affinity(report.headline, text) < 2
    )
      continue;
    const parts = Array.from(sentences.segment(text), ({ segment }) =>
      segment.trim(),
    ).filter(
      (line) =>
        line.length >= 25 &&
        line.length <= 320 &&
        /^[А-ЯЉЊЂЋЏЈ][А-Яа-яЉЊЂЋЏЈљњђћџј0-9 „”"’(),.%–—-]+\.$/u.test(line) &&
        !line.includes(".."),
    );
    if (parts.length < 2) continue;
    try {
      const { decision } = await askEditor(
        "summary",
        [[report.headline, parts.map((line, i) => [i + 1, line])]],
        key,
        send,
      );
      const summary = validSummary(decision?.sentences, parts, report.headline);
      if (summary) report.summary = summary;
    } catch (error) {
      stopped = !(error instanceof SyntaxError);
      console.warn(
        "Using source excerpt",
        error instanceof EditorRefusal ? error.message : "summary unavailable",
      );
    }
  }
}
