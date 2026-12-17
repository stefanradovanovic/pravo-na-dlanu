import { dailyUsage } from "../scripts/news-budget.mjs";
import { reviewPlan, readUsage } from "../scripts/news-editor";
import { investigationContext, summarizeNews } from "../scripts/news-summaries";
import { test } from "node:test";
import assert from "node:assert/strict";
import { reconcileNews, recentEvents } from "../scripts/news-events";
import {
  editNews,
  fingerprint,
  rejectionCache,
  reviewPriority,
  type EditorialHealth,
} from "../scripts/news-editor";
import {
  addNews,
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
      [1, 0, false, 98],
      [2, "drop", false],
    ]),
  );
  assert.equal(result[date].length, 1);
  assert.equal(result[date][0].summary, "НИН — " + excerpt);
  assert.equal(result[date][0].sources.length, 2);
  assert.equal(data[date][0].sources.length, 1);
});
test("missing decisions keep headlines, invalid responses and outages keep the baseline", async () => {
  const result = await editNews(
    data,
    entries,
    "test",
    reply([[1, 0, false, 98]]),
  );
  assert.equal(result[date].length, 2);
  for (const send of [
    reply([[0, 90, true]]),
    reply([[0, "invented", false]]),
    reply([
      [1, 0, false, 98],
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
    reply([[0, -1, false, 98]]),
    new Date("2026-12-14T15:00Z"),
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
          [1, 0, false, 98],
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
    reply([[1, 0, false, 98]]),
  );
  assert.equal(result[date].length, 3);
});

const now = new Date("2026-12-15T07:00Z");
const original = "Мацут: Сви из Барича ће добити кров над главом";
const follow = "Становници Барича добиће смештај, планира се трајно решење";
const reports: Timeline = {
  "2026-12-14": [
    {
      headline: original,
      reportedAt: "23:54",
      sources: [{ label: "Н1", url: entries[0].url }],
    },
  ],
  "2026-12-15": [
    {
      headline: follow,
      reportedAt: "00:05",
      automatic: true,
      historical: true,
      sources: [{ label: "Време", url: entries[1].url }],
    },
  ],
};
const candidate = {
  ...entries[1],
  date: "2026-12-15",
  title: follow,
  time: "00:05",
};

test("hourly merges differently worded cross-midnight coverage into a curated story only at high confidence", async () => {
  const result = await editNews(
    reports,
    [candidate],
    "test",
    async (url, init) => {
      assert.match(String(url), /\/edit$/);
      assert.ok(String(init?.body).includes(original));
      return Response.json({ decision: { rows: [[0, -1, false, 97]] } });
    },
    now,
  );
  assert.deepEqual(Object.keys(result), [date]);
  const kept = result[date][0];
  assert.equal(kept.headline, original);
  assert.equal(kept.reportedAt, "23:54");
  assert.ok(kept.historical);
  assert.equal(kept.sources[1].reportedDate, "2026-12-15");
  assert.equal(kept.sources[1].reportedAt, "00:05");
  for (const score of [94, undefined]) {
    const untouched = await editNews(
      reports,
      [candidate],
      "test",
      reply([[0, -1, false, score]]),
      now,
    );
    assert.deepEqual(untouched, reports);
  }
});

test("48 hours use the Serbian clock and exclude out-of-window reports", () => {
  const r = reports[date][0];
  const rows = recentEvents(
    {
      "2026-12-13": [
        { ...r, reportedAt: "07:59" },
        { ...r, reportedAt: "08:00" },
      ],
      "2026-12-15": [{ ...r, reportedAt: "08:01" }],
    },
    now,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].report.reportedAt, "08:00");
});
test("morning independently reviews published stories once and preserves all unique sources", async () => {
  let calls = 0;
  const send: typeof fetch = async (url, init) => {
    calls++;
    assert.match(String(url), /\/reconcile$/);
    assert.ok(Buffer.byteLength(String(init?.body)) <= 16000);
    return Response.json({ decision: { pairs: [[0, 1, 99]] } });
  };
  const result = await reconcileNews(reports, now, "key", send);
  assert.equal(result[date][0].sources.length, 2);
  assert.ok(result[date][0].historical);
  assert.equal(result["2026-12-15"], undefined);
  assert.deepEqual(await reconcileNews(result, now, "key", send), result);
  assert.equal(calls, 1);
  assert.equal(reports[date][0].sources.length, 1);
});
test("morning rejects low confidence, unknown IDs, incompatible actions, and protected posts", async () => {
  const answer = (pairs: number[][]) => async () =>
    Response.json({ decision: { pairs } });
  for (const pairs of [
    [[1, 0, 91]],
    [
      [1, 0, 99],
      [0, 11, 97],
    ],
    [[1, 0, 110]],
  ])
    assert.deepEqual(
      await reconcileNews(reports, now, "key", answer(pairs)),
      reports,
    );
  for (const patch of [
    { headline: "Суд одредио притвор" },
    {
      sources: [
        {
          label: "Студентска листа — објава",
          url: "https://studenti.org.rs/vesti/a",
        },
      ],
    },
    { automatic: undefined },
  ]) {
    const input = structuredClone(reports);
    Object.assign(input["2026-12-15"][0], patch);
    assert.deepEqual(
      await reconcileNews(input, now, "key", answer([[1, 0, 100]])),
      input,
    );
  }
  assert.equal(
    await reconcileNews(
      reports,
      now,
      "key",
      async () => new Response(null, { status: 503 }),
    ),
    reports,
  );
});

test("broader Serbian coverage needs explicit approval, even with multiple links", async () => {
  const titles = [
    "Glavni urbanista Novog Pazara predložio izmene plana",
    "Studenti iz Niša uskratili podršku lekaru VIDEO",
    "Još uvek traje vanredna provera",
    "Fudbal i studenti Novog Pazara na stadionu",
    "Parlament Finske odobrio promenu ustava",
    "Glavni urbanista Novog Pazara predložio izmene plana",
  ];
  const batch = titles.map((title, i) => ({
    date,
    title,
    name: "НИН",
    url: "https://nin.rs/politika/test" + i,
    ...(i === 2
      ? { description: "НУНС захтева одговорност јавних функционера." }
      : {}),
  }));
  const baseline = { ["2026-12-13"]: data[date] };
  assert.equal(addNews(baseline, batch).added.length, 0);
  const abroad = {
    ...batch[0],
    title: "Smena ministra zbog političkog sukoba",
    description: "Премијер Хрватске изјавио је да ће сменити министра.",
  };
  assert.equal(addNews(baseline, [abroad], 3).added.length, 0);
  const review = addNews(baseline, batch, 3);
  assert.equal(review.added.length, 3);
  assert.equal(review.attached.length, 1);
  assert.ok(review.added.every((x) => x.reviewOnly));
  assert.ok(!review.data[date][1].headline.includes("ВИДЕО"));
  for (const send of [
    reply([]),
    reply([[0, 999, false]]),
    async () => new Response(null, { status: 503 }),
  ]) {
    assert.deepEqual(
      await editNews(review.data, review.added, "test", send),
      baseline,
    );
  }
  assert.deepEqual(await editNews(review.data, review.added), baseline);
  const drops: Candidate[] = [];
  const result = await editNews(
    review.data,
    review.added,
    "test",
    async (_, init) => {
      assert.ok(String(init?.body).includes("НУНС захтева"));
      return Response.json({
        decision: {
          rows: [
            [0, "drop", false],
            [2, "keep", true],
          ],
        },
      });
    },
    new Date(),
    drops,
  );
  assert.deepEqual(drops, [review.added[0]]);
  assert.deepEqual(result[date], [review.data[date][2]]);
  assert.equal(result[date][0].summary, undefined);
});
test("cache stores only digests and revised reports can be reviewed", async () => {
  const hash = fingerprint(entries[0]);
  const memo = await rejectionCache("key", [entries[0]], async (url, init) => {
    assert.ok(String(url).endsWith("/rejections"));
    assert.equal(init?.body, JSON.stringify([[hash]]));
    return Response.json({ decision: [hash] });
  });
  assert.ok(memo.has(hash));
  assert.ok(
    !memo.has(fingerprint({ ...entries[0], description: "Нови подаци" })),
  );
  assert.equal(
    (
      await rejectionCache(
        "key",
        [],
        async () => new Response(null, { status: 503 }),
      )
    ).size,
    0,
  );
});

test("the midnight run still considers yesterday's dated listings", () => {
  const window = newsWindow(new Date("2026-12-15T23:02:00Z"));
  assert.ok(window.acceptsDate("2026-12-15"));
  assert.ok(window.accepts(new Date("2026-12-15T22:58:00Z")));
  assert.ok(!window.acceptsDate("2026-12-14"));
});

test("explicit domestic actions survive outages while uncertain reports stay pending", async () => {
  const titles = [
    "Studenti u blokadi: Mandati jesu lični, ali izborna pobeda nije ničiji lični kapital",
    "Todorić: Istragu o uzrocima eksplozije u Prvoj Iskri trebalo bi poveriti instituciji iz inostranstva (VIDEO)",
    "Glavni urbanista Novog Pazara podneo ostavku",
    "Studenti na neformalnom okupljanju u Nišu",
  ];
  const items = titles.map((title, i) => ({
    date,
    title,
    name: "НИН",
    url: "https://nin.rs/politika/" + i,
    description: i === 0 ? "Универзитет у Београду" : "Догађаји у Баричу",
  }));
  const all = addNews({}, items, 10);
  assert.deepEqual(
    all.added.map((x) => !!x.reviewOnly),
    [false, false, false, true],
  );
  for (const status of [429, 503]) {
    const health = { editor: "idle" as const };
    let calls = 0;
    const result = await editNews(
      all.data,
      all.added,
      "test",
      async () => {
        calls++;
        return new Response(null, { status });
      },
      new Date(),
      [],
      health,
    );
    assert.equal(calls, status === 429 ? 1 : 2);
    assert.equal(health.editor, "fallback");
    assert.equal(result[date].length, 3);
  }
});
test("one invalid batch retries cleanly without caching the failed decisions", async () => {
  let calls = 0;
  const status = { editor: "idle" as const };
  const rejected: Candidate[] = [];
  const result = await editNews(
    data,
    entries,
    "test",
    async () =>
      Response.json({
        decision: {
          rows:
            ++calls === 1
              ? [
                  [0, "drop", false],
                  [1, 999, false],
                ]
              : [
                  [0, "keep", false],
                  [1, "keep", false],
                  [2, "drop", false],
                ],
        },
      }),
    new Date(),
    rejected,
    status,
  );
  assert.equal(calls, 2);
  assert.deepEqual(rejected, [entries[2]]);
  assert.equal(result[date].length, 2);
  assert.equal(status.editor, "reviewed");
});

const second = "Одборници ће разматрати и план улагања у градске школе.";
const summaryText =
  excerpt +
  " " +
  second +
  " Расправа о буџету одржаће се у сали градске скупштине.";
const candidates = entries.map((entry) => ({ ...entry, summaryText }));

test("only a surviving new story gets a plain summary from its own RSS text", async () => {
  const timeline = { [date]: structuredClone(data[date].slice(0, 1)) };
  let calls = 0;
  const summary = excerpt + " " + second;
  await summarizeNews(timeline, candidates, "key", async (url, init) => {
    calls++;
    assert.match(String(url), /\/summary$/);
    assert.deepEqual(JSON.parse(String(init?.body)), [
      [
        entries[0].title,
        [
          [1, excerpt],
          [2, second],
          [3, "Расправа о буџету одржаће се у сали градске скупштине."],
        ],
      ],
    ]);
    return Response.json({ decision: JSON.stringify({ sentences: [2, 1] }) });
  });
  assert.equal(calls, 1);
  assert.equal(timeline[date][0].summary, summary);
});

test("longer RSS articles supply four sentences without changing the source excerpt", async () => {
  const lines = [
    excerpt,
    second,
    "Расправа је заказана за петак ујутру.",
    "Градски одборници ће гласати после расправе.",
  ];
  const xml =
    "<rss xmlns:content='http://purl.org/rss/1.0/modules/content/'><channel><item><title>Test</title><link>" +
    entries[0].url +
    "</link><pubDate>Mon, 14 Dec 2026 22:40:00 GMT</pubDate><description>" +
    excerpt +
    "</description><content:encoded><![CDATA[<p>" +
    lines.join("</p><p>") +
    "</p>]]></content:encoded></item></channel></rss>";
  const [item] = parseNews(sources[8], xml, new Date("2026-12-15T07:10Z"));
  assert.equal(item.description, excerpt);
  assert.equal(item.excerpt, excerpt);
  assert.equal(item.summaryText, lines.join(" "));
  const timeline = structuredClone(data);
  await summarizeNews(timeline, [item], "key", async () =>
    Response.json({ decision: { sentences: [4, 2, 3, 1] } }),
  );
  assert.equal(timeline[date][0].summary, lines.join(" "));
});

test("budget refusal stops inference but keeps matching excerpts for subsequent stories", async () => {
  const timeline = structuredClone(data);
  let calls = 0;
  await summarizeNews(timeline, candidates, "key", async () => {
    calls++;
    return new Response(null, { status: 429 });
  });
  assert.equal(calls, 1);
  assert.deepEqual(
    timeline[date].map((r) => r.summary),
    ["НИН — " + excerpt, "НИН — " + excerpt, undefined],
  );
});

test("invalid sentence selections and short inputs fall back to source text", async () => {
  for (const sentences of [
    null,
    [1, 1],
    [0, 2],
    [1, 99],
    ["1", 2],
    [1],
    [1, 2, 3, 4, 5],
    "текст",
  ]) {
    const timeline = structuredClone(data);
    await summarizeNews(timeline, [candidates[0]], "key", async () =>
      Response.json({ decision: { sentences } }),
    );
    assert.equal(timeline[date][0].summary, "НИН — " + excerpt);
  }
  const timeline = structuredClone(data);
  let calls = 0;
  await summarizeNews(timeline, entries, "key", async () => {
    calls++;
    throw Error();
  });
  assert.equal(calls, 0);
  assert.equal(timeline[date][0].summary, "НИН — " + excerpt);
});

const scanTime = new Date("2026-12-15T08:00:00Z");
test("a later source fills a missing summary from one complete sentence without another story", async () => {
  const report = structuredClone(data[date][0]);
  const lead =
    "Скупштина Београда расправљаће о буџету, а одборници ће размотрити и предлог да се издвоји додатни новац за школе.";
  const other = {
    ...entries[1],
    name: "Н1",
    url: "https://n1info.rs/vesti/izvestaj/",
    excerpt: undefined,
    summaryText: lead,
  };
  report.sources.push({ url: other.url, label: "Н1 — " + other.title });
  const timeline = { [date]: [report] };
  const before = structuredClone(report);
  const stats = await summarizeNews(
    timeline,
    [other],
    "key",
    async () => assert.fail(),
    {
      now: scanTime,
      added: [],
      attached: [other],
      download: async () => assert.fail(),
    },
  );
  assert.equal(stats.excerpt, 1);
  assert.deepEqual(report, { ...before, summary: "Н1 — " + lead });
});

test("retries use only approved article URLs and reject clipped leads, ads and repeated headlines", async () => {
  const r = structuredClone(data[date][0]);
  r.sources.unshift({
    url: "https://nin.rs.evil.org/politika/1",
    label: "НИН",
  });
  const timeline = {
    [date]: [
      r,
      { ...r, automatic: undefined },
      { ...r, summary: "Постојећи сажетак." },
    ],
  };
  const downloads: string[] = [];
  const scan = {
    now: scanTime,
    added: [],
    attached: [],
    download: async (url: string) => {
      downloads.push(url);
      return (
        '<meta property="og:description" content="Скупштина Београда о предлогу буџета…"><article><aside><p>' +
        excerpt +
        "</p></aside><p>" +
        r.headline +
        ".</p></article>"
      );
    },
  };
  const send = async () => assert.fail();
  const stats = await summarizeNews(timeline, [], "key", send, scan);
  assert.equal(stats.unapprovedSource, 1);
  assert.equal(r.summary, undefined);
  assert.deepEqual(downloads, [entries[0].url]);
  await summarizeNews(timeline, [], "key", send, {
    ...scan,
    download: async () =>
      "<article><p>Skupština Beograda će na sednici u petak razmatrati predlog budžeta.</p></article>",
  });
  assert.equal(r.summary, "НИН — " + excerpt);
  assert.equal(timeline[date][1].summary, undefined);
  assert.equal(timeline[date][2].summary, "Постојећи сажетак.");
  await summarizeNews(timeline, [], "key", send, scan);
  assert.equal(downloads.length, 1);
});

test("article failures leave room for another outlet and limit the retry batch", async () => {
  const r = structuredClone(data[date][0]);
  r.sources.push({ url: entries[1].url, label: "НИН" });
  const timeline = { [date]: [r] };
  const stats = await summarizeNews(timeline, [], "key", fetch, {
    now: scanTime,
    added: [],
    attached: [],
    download: async (url) => {
      if (url === entries[0].url) throw Error("timeout");
      return '<meta name="description" content="' + excerpt + '">';
    },
  });
  assert.equal(stats.downloadFailed, 1);
  assert.equal(r.summary, "НИН — " + excerpt);
  const old = Array.from({ length: 20 }, () => structuredClone(data[date][0]));
  let requests = 0;
  const counts = await summarizeNews({ [date]: old }, [], "key", fetch, {
    now: scanTime,
    added: [],
    attached: [],
    download: async () => {
      requests++;
      return "";
    },
  });
  assert.equal(requests, 16);
  assert.equal(counts.retryDeferred, 4);
});

test("a drop cannot suppress a domestic emergency or cache its rejection, but matching reports can merge", async () => {
  const candidates = [
    { ...entries[0], title: "Мањи пожар на трафостаници у кругу Крушика" },
    {
      ...entries[1],
      title: "Пожар код Крушика у Ваљеву, на терену су ватрогасци",
      description: "Пожар на трафостаници код фабрике у Ваљеву.",
    },
  ];
  const result = addNews({}, candidates);
  assert.equal(result.added.length, 2);
  const rejected: Candidate[] = [];
  const kept = await editNews(
    result.data,
    result.added,
    "key",
    reply([
      [0, "drop", false],
      [1, "drop", false],
    ]),
    now,
    rejected,
  );
  assert.equal(kept[date].length, 2);
  assert.deepEqual(rejected, []);
  const merged = await editNews(
    result.data,
    result.added,
    "key",
    reply([
      [0, "keep", false],
      [1, 0, false, 99],
    ]),
    now,
  );
  assert.equal(merged[date].length, 1);
  assert.equal(merged[date][0].sources.length, 2);
});

test("a short RSS lead can grow into five distinct, ordered sentences from one article", async () => {
  const timeline = { [date]: [structuredClone(data[date][0])] };
  const paragraphs = [
    excerpt,
    "У предложеном буџету више новца него претходне године предвиђено је за обнову школа у центру града.",
    "Обнова ће обухватити и постављање нових прозора и замену система за грејање у три основне школе.",
    "Директори школа су на седници одбора предложили да радови почну одмах после завршетка наставе.",
    "Одборници ће о предлогу гласати у петак после расправе о свим амандманима које је поднела опозиција.",
  ];
  const html =
    "<article>" +
    [...paragraphs, excerpt].map((s) => "<p>" + s + "</p>").join("") +
    "</article><article><p>Неповезана вест о другој седници скупштине града.</p></article>";
  const stats = await summarizeNews(
    timeline,
    [entries[0]],
    "key",
    async (_, init) => {
      const [[, parts]] = JSON.parse(String(init?.body));
      assert.deepEqual(
        parts.map((p: [number, string]) => p[1]),
        paragraphs,
      );
      return Response.json({
        decision: { sentences: [4, 2, 1, 5, 3] },
        usage: { neurons: 2.75 },
        remaining: 1497,
      });
    },
    {
      now: scanTime,
      added: [entries[0]],
      attached: [],
      download: async () => html,
    },
  );
  assert.equal(timeline[date][0].summary, paragraphs.join(" "));
  assert.equal(stats.requests, 1);
  assert.equal(stats.atLeast400, 1);
  assert.equal(stats.measuredNeurons, 2.75);
  assert.equal(stats.dailyRemaining, 1497);
});
test("a new story keeps a short verified lead if the article and model are unavailable", async () => {
  const timeline = { [date]: [structuredClone(data[date][0])] };
  const stats = await summarizeNews(
    timeline,
    [entries[0]],
    "key",
    async () => assert.fail(),
    {
      now: scanTime,
      added: [entries[0]],
      attached: [],
      download: async () => {
        throw Error("offline");
      },
    },
  );
  assert.equal(stats.downloadFailed, 1);
  assert.equal(timeline[date][0].summary, "НИН — " + excerpt);
});

function reviewFixture(count: number) {
  const added: Candidate[] = Array.from({ length: count }, (_, i) => ({
    ...entries[0],
    title: "Скупштина Београда о предлогу буџета за округ " + i,
    url: "https://nin.rs/politika/report-" + i,
    reviewOnly: true,
    description: "Извештај о раду одбора. ".repeat(11),
  }));
  const baseline: Timeline = {
    [date]: added.map(({ title, url }) => ({
      headline: title,
      automatic: true,
      sources: [{ label: "НИН", url }],
    })),
  };
  return { added, baseline };
}

test("all 29 stories fit successive bounded batches with local IDs and metered totals", async () => {
  const { added, baseline } = reviewFixture(29);
  for (const [i, item] of added.entries()) {
    item.excerpt = excerpt.repeat(3);
    item.title = baseline[date][i].headline =
      item.title + " детаљи расправе".repeat(9);
  }
  const seen = new Set<string>();
  const health: EditorialHealth = { editor: "idle" };
  let calls = 0;
  const result = await editNews(
    baseline,
    added,
    "key",
    async (_, init) => {
      calls++;
      const body = String(init?.body);
      assert.ok(Buffer.byteLength(body) <= 9000);
      const rows = JSON.parse(body) as [number, string, string, string][];
      const current = rows.filter(([id]) => id >= 0);
      assert.ok(current.length > 0 && current.length <= 10);
      assert.ok(Buffer.byteLength(JSON.stringify(current)) <= 7000);
      for (const [id, , , title] of rows) assert.equal(seen.has(title), id < 0);
      current.forEach(([id, , , title], i) => {
        assert.equal(id, i);
        seen.add(title);
      });
      return Response.json({
        decision: { rows: current.map(([id]) => [id, "keep", false]) },
        usage: { neurons: 7.5 },
      });
    },
    new Date("2026-12-14T15:00Z"),
    [],
    health,
  );
  assert.equal(seen.size, 29);
  assert.equal(result[date].length, 29);
  assert.ok(calls > 3);
  assert.equal(health.editor, "reviewed");
  assert.deepEqual(health.usage, {
    requests: calls,
    metered: calls,
    neurons: calls * 7.5,
    decisions: 29,
    candidates: 29,
  });
});

test("later batches may attach to earlier decisions, never to unreviewed stories", async () => {
  const { added, baseline } = reviewFixture(11);
  for (const item of added) delete item.description;
  added[10].title = baseline[date][10].headline = added[9].title;
  let calls = 0;
  const result = await editNews(
    baseline,
    added,
    "key",
    async (_, init) => {
      const rows = JSON.parse(String(init?.body)) as [
        number,
        string,
        string,
        string,
      ][];
      const current = rows.filter(([id]) => id >= 0);
      if (++calls === 1)
        return Response.json({
          decision: { rows: current.map(([id]) => [id, "keep", false]) },
        });
      const target = rows.find(
        ([id, , , title]) => id < 0 && title === added[9].title,
      );
      assert.ok(target);
      return Response.json({ decision: { rows: [[0, target[0], false, 99]] } });
    },
    new Date("2026-12-14T15:00Z"),
  );
  assert.equal(calls, 2);
  assert.equal(result[date].length, 10);
  assert.equal(result[date][9].sources[1].url, added[10].url);
});

test("budget refusal stops requests and preserves prior decisions and standard fallback", async () => {
  const { added, baseline } = reviewFixture(29);
  for (const item of added) delete item.description;
  added[28].reviewOnly = false;
  let calls = 0;
  const health: EditorialHealth = { editor: "idle" };
  const rejected: Candidate[] = [];
  const result = await editNews(
    baseline,
    added,
    "key",
    async (_, init) => {
      if (++calls > 1) return new Response(null, { status: 429 });
      const rows = JSON.parse(String(init?.body)) as [number][];
      return Response.json({
        decision: {
          rows: rows.map(([id]) => [id, id === 0 ? "drop" : "keep", false]),
        },
        usage: { neurons: 11 },
      });
    },
    new Date("2026-12-14T15:00Z"),
    rejected,
    health,
  );
  assert.equal(calls, 2);
  assert.equal(health.editor, "partial");
  assert.equal(health.usage?.neurons, 11);
  assert.deepEqual(rejected, [added[0]]);
  assert.deepEqual(
    result[date].map((r) => r.sources[0].url),
    [...added.slice(1, 10), added[28]].map((e) => e.url),
  );
});

test("emergencies and investigative reports lead routine review candidates", () => {
  const routine = { ...entries[0], reviewOnly: true };
  const urgent = {
    ...routine,
    title: "Пожар у болници у Нишу, евакуација пацијената",
  };
  const investigation = { ...routine, name: "КРИК" };
  assert.ok(reviewPriority(urgent) < reviewPriority(investigation));
  assert.ok(reviewPriority(investigation) < reviewPriority(routine));
});

test("short review context keeps whole words and the original publishable text", async () => {
  const { added, baseline } = reviewFixture(1);
  const detail =
    "Градски одбор је одлучио да објави датум седнице и имена учесника. ";
  const description = excerpt + " " + detail.repeat(3);
  added[0].description = description;
  added[0].summaryText = description;
  const before = structuredClone(added);
  let prompt: string[] | undefined;
  const result = await editNews(baseline, added, "key", async (_, init) => {
    prompt = JSON.parse(String(init?.body))[0];
    return Response.json({ decision: { rows: [[0, "keep", true]] } });
  });
  assert.ok(prompt);
  assert.equal(prompt[3], added[0].title);
  assert.equal(prompt[4], excerpt);
  assert.ok(prompt[6].startsWith(detail.trim()));
  assert.ok(prompt[6].endsWith("..."));
  assert.ok(
    detail.repeat(3).startsWith(prompt[6].replace(/\.\.\.$/, "") + " "),
  );
  assert.ok(prompt[4].length + prompt[6].length <= 160);
  assert.deepEqual(added, before);
  assert.equal(result[date][0].summary, "НИН — " + excerpt);
});

test("ordinary decisions cannot ride on a critical batch and no approval is invented", async () => {
  const { added, baseline } = reviewFixture(3);
  added[0].title = baseline[date][0].headline = "Пожар у болници у Нишу";
  added[0].reviewOnly = false;
  added[1].name = "КРИК";
  const status: EditorialHealth = { editor: "idle" };
  const flags: string[] = [];
  const result = await editNews(
    baseline,
    added,
    "key",
    async (_, init) => {
      flags.push(
        new Headers(init?.headers).get("X-Vesti-Critical") ?? "routine",
      );
      assert.equal(
        JSON.parse(String(init?.body)).filter((r: number[]) => r[0] >= 0)
          .length,
        1,
      );
      return flags.length === 1
        ? Response.json({
            decision: { rows: [[0, "drop", false]] },
            usage: { neurons: 7 },
          })
        : new Response(null, { status: 429 });
    },
    new Date(),
    [],
    status,
    dailyUsage(5600, 500),
  );
  assert.deepEqual(flags, ["1", "routine"]);
  assert.equal(result[date].length, 1);
  assert.equal(result[date][0].headline, added[0].title);
  assert.equal(status.editor, "partial");
  const reserve = reviewPlan(baseline, added, dailyUsage(6300, 1450));
  assert.deepEqual(reserve.review, [added[0]]);
  const local = await editNews(
    baseline,
    added,
    "key",
    async () => assert.fail(),
    new Date(),
    [],
    status,
    dailyUsage(7500, 1500),
  );
  assert.equal(local[date].length, 1);
  assert.equal(status.usage, undefined);
});
test("budget telemetry and existing long summaries do not require generation", async () => {
  const budget = await readUsage("key", async (url) => {
    assert.ok(String(url).endsWith("/budget"));
    return Response.json({ decision: { editing: 5300, summaries: 900 } });
  });
  assert.equal(budget?.mode, "reduced");
  const report = { ...data[date][0], summary: excerpt.repeat(7) };
  const stats = await summarizeNews(
    { [date]: [report] },
    candidates,
    "key",
    async () => assert.fail(),
    {
      budget,
      now: scanTime,
      added: candidates,
      attached: [],
      download: async () => assert.fail(),
    },
  );
  assert.equal(stats.requests, undefined);
  assert.equal(report.summary, excerpt.repeat(7));
});

test("a surge keeps the urgent story and attaches corroboration even at capacity", () => {
  const emergency = {
    ...entries[0],
    title: "Пожар у болници у Нишу, пацијенти евакуисани",
  };
  const more = [
    entries[0],
    emergency,
    { ...emergency, url: entries[1].url, name: "Н1" },
  ];
  more[0] = { ...entries[0], url: entries[2].url };
  const result = addNews(
    {},
    more.sort((a, b) => reviewPriority(a) - reviewPriority(b)),
    0,
    undefined,
    1,
  );
  assert.deepEqual(result.added, [emergency]);
  assert.equal(result.data[date].length, 1);
  assert.equal(result.data[date][0].sources.length, 2);
  const baseline = addNews(result.data, [more[2]], 0, undefined, 0);
  assert.equal(baseline.added.length, 0);
});
test("high usage reduces routine review but keeps investigations eligible while funded", () => {
  const { added, baseline } = reviewFixture(3);
  added[0].name = "КРИК";
  added[1].reviewOnly = false;
  assert.deepEqual(
    reviewPlan(baseline, added, dailyUsage(4400, 500)).review,
    added,
  );
  const reduced = reviewPlan(baseline, added, dailyUsage(5100, 950));
  assert.deepEqual(reduced.review, [added[0], added[1]]);
  assert.deepEqual(reduced.deferred, [added[2]]);
});

test("public sponsorship investigations reach review with article context", async () => {
  const item = {
    ...entries[0],
    name: "КРИК",
    url: "https://www.krik.rs/ugovori/",
    title: "Telekom sponzorisao pevačicu ugovorima vrednim 2,36 miliona evra",
    description: undefined,
    excerpt: undefined,
    summaryText: undefined,
  };
  const { added, data } = addNews({}, [item], "spending");
  assert.equal(added[0]?.reviewOnly, true);
  assert.equal(added.length, 1);
  assert.equal(reviewPriority({ ...item, name: "НИН" }), 1);
  assert.equal(
    addNews(
      data,
      [
        {
          ...item,
          url: "https://www.krik.rs/koncert/",
          title: "Privatni sponzor najavio koncert pevačice",
        },
      ],
      1,
    ).added.length,
    0,
  );
  const text = "Документи о исплатама државног предузећа. ".repeat(8).trim();
  await investigationContext(
    added[0],
    async () =>
      `<body class="single-post"><div class="elementor-widget-text-editor"><p>${text}</p></div></body>`,
  );
  let detail;
  await editNews(data, added, "key", async (_, init) => {
    detail = JSON.parse(String(init?.body))[0][6];
    return Response.json({ decision: { rows: [[0, "keep", false]] } });
  });
  assert.equal(detail, text);
});

test("rejection audit associates reasons with local IDs even after ranking", async (t) => {
  const { added, baseline } = reviewFixture(2);
  const log = t.mock.method(console, "log", () => {});
  await editNews(baseline, added, "key", async () =>
    Response.json({
      decision: {
        rows: [
          [1, "drop", false, 0],
          [0, "keep", false, 0],
        ],
        reasons: { "1": "advertising" },
      },
    }),
  );
  const audit = log.mock.calls.find((c) => c.arguments[0] === "News rejection");
  assert.ok(audit);
  assert.deepEqual(JSON.parse(audit.arguments[1]), {
    source: added[1].name,
    title: added[1].title,
    url: added[1].url,
    reason: "advertising",
  });
});
