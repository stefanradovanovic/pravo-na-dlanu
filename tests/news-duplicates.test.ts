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
test("shortened quotes and corroborated reports add sources without replacing published stories", () => {
  for (const [original, title, url] of [
    [
      "Бауцал: Не заборавимо због чега смо се окупили око Студентског покрета – циљ је демократска Србија, правда и владавина закона",
      "Бауцал: Не заборавимо шта нас је окупило, циљ је демократска Србија",
      "https://example.org/quote",
    ],
    [
      "Туча у Скупштини Косова, Харадинај ударио посланика Самоопредељења, опозиција напустила салу",
      "Туча у парламенту у Приштини - Тачи ошамарио посланика Самоопредељења",
      "https://example.org/haradinaj-samar-skupstina.html",
    ],
  ]) {
    const existing = collect([original])[0];
    const incoming = { title, date: day, time: "18:40", name: "Извор", url };
    const result = addNews({ [day]: [existing] }, [incoming]);
    assert.deepEqual(result.added, []);
    assert.deepEqual(result.attached, [incoming]);
    assert.equal(result.data[day].length, 1);
    const [story] = result.data[day];
    assert.deepEqual(
      { ...story, sources: story.sources.slice(0, 1) },
      existing,
    );
    assert.equal(story.sources[1].reportedAt, "18:40");
    assert.deepEqual(addNews(result.data, [incoming]).data, result.data);
  }
});

test("context nominates paraphrases for review and preserves the published ID", async () => {
  const original = "Град Београд обнавља школска дворишта на Врачару";
  const later = "Нова игралишта за децу на Врачару, Београд финансира радове";
  const reports = collect([original, later]);
  reports[1].reportedAt = "18:00";
  const url = reports[1].sources[0].url;
  const data = { [day]: reports };
  const review = (confidence: number) =>
    reconcileNews(
      data,
      now,
      "key",
      async (_, init) => {
        assert.match(String(init?.body), /школска дворишта/);
        return Response.json({ decision: { pairs: [[0, 1, confidence]] } });
      },
      new Set([url]),
      new Map([[url, "Град Београд обнавља школска дворишта на Врачару."]]),
    );
  assert.deepEqual(await review(94), data);
  const result = await review(99);
  assert.equal(result[day].length, 1);
  assert.equal(result[day][0].headline, original);
  assert.equal(result[day][0].sources[1].url, url);
  assert.equal(result[day][0].mergedIds, undefined);
});

test("assembly fight coverage needs corroboration when the named actors differ", async () => {
  const first =
    "Туча у Скупштини Косова, Харадинај ударио посланика Самоопредељења, опозиција напустила салу";
  const later =
    "Туча у парламенту у Приштини - Тачи ошамарио посланика Самоопредељења";
  const reports = collect([first, later]);
  const data = { [day]: reports };
  assert.deepEqual(await reconcileNews(data, now), data);
  reports[1].sources[0].url =
    "https://www.rts.rs/vesti/politika/6108658/haradinaj-samar-skupstina.html";
  const result = await reconcileNews(data, now);
  assert.equal(result[day].length, 1);
  assert.equal(result[day][0].headline, first);
  assert.equal(result[day][0].sources[1].reportedAt, "20:31");
  assert.deepEqual(result[day][0].mergedIds, [
    stories({ [day]: [reports[1]] })[0].id,
  ]);
  assert.deepEqual(await reconcileNews(result, now), result);
  for (const other of [
    later.replace("Приштини", "Београду"),
    later.replace("Самоопредељења", "опозиције"),
    later.replace("ошамарио", "није ошамарио"),
    "Реакције на тучу у парламенту у Приштини",
  ]) {
    reports[1].headline = other;
    assert.deepEqual(await reconcileNews(data, now), data);
  }
});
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
