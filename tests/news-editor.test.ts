import { test } from "node:test";
import assert from "node:assert/strict";
import { editNews } from "../scripts/news-editor";
import {
  newsWindow,
  parseNews,
  type Candidate,
} from "../scripts/news-publisher";
import { sources } from "../scripts/news-sources";
import type { Timeline } from "../src/lib/timeline-model";

test("morning catches overnight reports in winter and across both clock changes", () => {
  for (const [now, first] of [
    ["2026-12-15T07:00Z", "2026-12-14T21:00Z"],
    ["2026-03-29T06:00Z", "2026-03-28T21:00Z"],
    ["2026-10-25T07:00Z", "2026-10-24T20:00Z"],
    ["2026-07-12T09:59Z", "2026-07-11T20:00Z"],
  ]) {
    const window = newsWindow(new Date(now));
    assert.ok(window.accepts(new Date(first)));
    assert.ok(window.acceptsDate(first.slice(0, 10)));
    assert.ok(!window.accepts(new Date(Date.parse(first) - 1)));
    assert.ok(!window.accepts(new Date(Date.parse(now) + 1)));
    assert.ok(!window.accepts(new Date("bad")));
  }
  const day = newsWindow(new Date("2026-12-15T11:00Z"));
  assert.ok(!day.acceptsDate("2026-12-14"));
  assert.ok(!day.accepts(new Date("2026-12-15T04:59Z")));
  assert.ok(day.accepts(new Date("2026-12-15T05:00Z")));
});

const date = "2026-12-14";
const excerpt =
  "Скупштина Београда ће на седници у петак разматрати предлог буџета.";
const entries: Candidate[] = [
  "Скупштина Београда о предлогу буџета",
  "Предлог буџета пред одборницима Скупштине Београда",
  "Спортске вести из Европе",
].map((title, i) => ({
  date,
  title,
  name: "НИН",
  url: "https://nin.rs/politika/" + i,
  excerpt,
}));
const data: Timeline = {
  [date]: entries.map((e) => ({
    headline: e.title,
    automatic: true,
    sources: [{ url: e.url, label: e.name }],
  })),
};
function reply(rows: unknown[]): typeof fetch {
  return async () => Response.json({ decision: { rows } });
}
test("RSS keeps the local previous date and extracts one attributed sentence", () => {
  const xml =
    "<rss><channel><item><title>Test</title><link>" +
    entries[0].url +
    "</link><pubDate>Mon, 14 Dec 2026 22:40:00 GMT</pubDate><description><![CDATA[<p>" +
    excerpt +
    " Друга реченица.</p>]]></description></item></channel></rss>";
  const [item] = parseNews(sources[8], xml, new Date("2026-12-15T07:10Z"));
  assert.equal(item.date, date);
  assert.equal(item.time, "23:40");
  assert.equal(item.excerpt, excerpt);
});
test("editor selects source text, groups evidence and skips unrelated items", async () => {
  const result = await editNews(
    data,
    entries,
    "test",
    reply([
      [0, "keep", true],
      [1, 0, false],
      [2, "drop", false],
    ]),
  );
  assert.equal(result[date].length, 1);
  assert.equal(result[date][0].summary, "НИН — " + excerpt);
  assert.equal(result[date][0].sources.length, 2);
  assert.equal(data[date][0].sources.length, 1);
});
test("missing decisions keep headlines, invalid responses and outages keep the baseline", async () => {
  const result = await editNews(data, entries, "test", reply([[1, 0, false]]));
  assert.equal(result[date].length, 2);
  for (const send of [
    reply([[0, 90, true]]),
    reply([[0, "invented", false]]),
    reply([
      [1, 0, false],
      [0, 1, false],
    ]),
    reply([
      [1, "drop", false],
      [1, "keep", false],
    ]),
    async () => new Response(null, { status: 429 }),
  ]) {
    assert.equal(await editNews(data, entries, "test", send), data);
  }
  assert.equal(await editNews(data, entries), data);
});
test("published stories retain their original title and acquire matching source links", async () => {
  const result = await editNews(
    data,
    [entries[1]],
    "test",
    reply([[0, -1, false]]),
  );
  assert.equal(result[date][0].headline, entries[0].title);
  assert.equal(result[date][0].sources.length, 2);
});

test("history follows the surviving story, including older AI responses and missing decisions", async () => {
  const result = await editNews(data, entries, "test", async () =>
    Response.json({
      decision: {
        historical: [1, 2],
        rows: [
          [1, 0, false],
          [2, "drop", false],
        ],
      },
    }),
  );
  assert.equal(result[date].length, 2);
  assert.ok(result[date].every((report) => report.historical));
  assert.equal(
    result[date].find((r) => r.headline === entries[0].title)?.sources.length,
    2,
  );
  assert.equal(
    await editNews(data, entries, "test", async () =>
      Response.json({ decision: { historical: [55], rows: [] } }),
    ),
    data,
  );
});

test("a detention request and an order cannot be merged by the editor", async () => {
  const different = structuredClone(data);
  different[date][0].headline =
    "Тужилаштво затражило притвор за осумњиченог у Београду";
  different[date][1].headline = "Суд одредио притвор за осумњиченог у Београду";
  const result = await editNews(
    different,
    entries,
    "test",
    reply([[1, 0, false]]),
  );
  assert.equal(result[date].length, 3);
});
