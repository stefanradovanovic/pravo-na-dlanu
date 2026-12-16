import { test } from "node:test";
import assert from "node:assert/strict";
import { addNews } from "../scripts/news-publisher";
import { reconcileNews } from "../scripts/news-events";
import { stories } from "../src/lib/news";
import type { Timeline } from "../src/lib/timeline-model";

const day = "2026-12-16";
const now = new Date("2026-12-16T21:00Z");
const quotes = [
  "Чупић: Надам се да ћу 23. децембра ујутро имати име мандатара на свом столу",
  'Александар Чупић: "Очекујем име мандатара 23. децембра на свом столу"',
  "Чупић: Очекујем име мандатара 23. децембра на свом столу",
  "Александар Чупић: Надам се да ћу 23. децембра ујутру имати име на столу и да ћу моћи да предложим мандатара",
  "Чупић: Име мандатара очекујем на свом столу 23. децембра, након тога следи избор министара",
];
const separate =
  'Чупић: Степен одговорности институција за безбедност у "Првој искри" утврдиће тужилаштво';
function collect(titles: string[]) {
  return addNews(
    {},
    titles.map((title, i) => ({
      title,
      date: day,
      time: "20:3" + i,
      name: "Извор",
      url: "https://example.org/" + i,
    })),
    30,
    () => ({ mode: "include", name: "Тест", pattern: /.*/ }),
  ).data[day];
}
test("outlet wording, speaker aliases and word order preserve one dated statement", () => {
  for (const rows of [quotes, quotes.toReversed()]) {
    const result = collect([...rows, separate]);
    assert.equal(result.length, 2);
    assert.equal(result[0].sources.length, 5);
    assert.equal(result[1].headline, separate);
  }
});
test("speakers, dates, denial and distinct actions remain separate", () => {
  for (const other of [
    quotes[2].replace("23.", "24."),
    quotes[2].replace("децембра", "јануара"),
    quotes[2].replace("Очекујем", "Не очекујем"),
    quotes[2].replace("Чупић", "Петровић"),
    quotes[2].replace("Очекујем", "Добио сам"),
  ])
    assert.equal(collect([quotes[2], other]).length, 2, other);
});
test("offline second pass retains original IDs, timestamps and sources across midnight", async () => {
  const data: Timeline = {
    [day]: collect([quotes[0]]),
    "2026-12-15": [
      {
        ...collect([quotes[1]])[0],
        reportedAt: "23:50",
        sources: [{ url: "https://example.org/earlier", label: "РТВ" }],
      },
    ],
  };
  const incoming = stories({ [day]: data[day] })[0];
  const result = await reconcileNews(data, now);
  const kept = stories(result);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].sources[1].reportedDate, day);
  assert.deepEqual(kept[0].mergedIds, [incoming.id]);
  assert.deepEqual(await reconcileNews(result, now), result);
});

test("same surname alone cannot join two different known speakers", () => {
  const rows = collect([
    quotes[1],
    quotes[1].replace("Александар", "Марко"),
    quotes[2],
  ]);
  assert.equal(rows.length, 3);
});
test("unambiguous office title can stand in for full speaker attribution", () => {
  const full = "Председник Народне скупштине Александар Чупић";
  assert.equal(
    collect([
      quotes[2].replace("Чупић", full),
      quotes[2].replace("Чупић", "Председник Народне скупштине"),
    ]).length,
    1,
  );
});
test("focused reconciliation sends only plausible pairs and preserves rooms", async () => {
  const data: Timeline = {
    [day]: [
      "Скупштина Београда расправља о буџету за школе у петак",
      "Буџет за школе на дневном реду Скупштине Београда у петак",
      separate,
    ].map((headline, i) => ({
      headline,
      automatic: true,
      reportedAt: "20:1" + i,
      sources: [{ label: "Извор", url: "https://example.org/" + i }],
    })),
  };
  const fresh = new Set(["https://example.org/1"]);
  let calls = 0;
  const result = await reconcileNews(
    data,
    now,
    "key",
    async (url, init) => {
      calls++;
      assert.match(String(url), /reconcile$/);
      assert.equal(JSON.parse(String(init?.body)).length, 2);
      return Response.json({ decision: { pairs: [[1, 0, 98]] } });
    },
    fresh,
  );
  assert.equal(calls, 1);
  assert.equal(result[day].length, 2);
  assert.equal(result[day][0].mergedIds?.length, 1);
  assert.equal(result[day][1].headline, separate);
  assert.deepEqual(
    await reconcileNews(
      data,
      now,
      "key",
      async () => new Response(null, { status: 429 }),
      fresh,
    ),
    data,
  );
});
