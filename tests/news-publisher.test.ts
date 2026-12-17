import { compileTopics } from "../scripts/news-topics";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addNews,
  articleURL,
  cyrillic,
  parseNews,
  studentStatement,
} from "../scripts/news-publisher";
import { cleanArchive, isMilestone } from "../scripts/news-retention";
import { timelineSchema } from "../src/lib/timeline-model";
import { sources, readFeed } from "../scripts/news-sources";
import { stories, age, localClock } from "../src/lib/news";

const now = new Date("2026-12-15T14:00:00Z");
const candidate = {
  name: "НИН",
  url: "https://nin.rs/politika/vesti/123/test",
  title: "Skupština Beograda o rebalansu budžeta za narednu godinu",
  date: "2026-12-15",
  time: "14:20",
};

test("KRIK and Radar investigations can reach review without headline keywords", () => {
  const base = addNews({}, [candidate]).data;
  const reports = [
    {
      ...candidate,
      name: sources[12].name,
      url: "https://www.krik.rs/telekom-ugovori/",
      title:
        "Telekom sa Jelenom Karleušom sklopio osam ugovora vrednih 2,36 miliona evra",
    },
    {
      ...candidate,
      name: sources[26].name,
      url: "https://radar.nova.rs/drustvo/tragedija-baric-profit-iznad-bezbednosti/",
      title: "Profit iznad bezbednosti",
    },
    {
      ...candidate,
      name: sources[26].name,
      url: "https://radar.nova.rs/ekonomija/dugovanja/",
      title: "Nezakonito stekli 40 miliona evra, a državi duguju za poreze",
    },
  ];
  assert.equal(addNews(base, reports).added.length, 0);
  assert.deepEqual(
    addNews(base, reports, 3).added,
    reports.map((entry) => ({ ...entry, reviewOnly: true })),
  );
  assert.equal(addNews(base, reports, 1).added.length, 1);
  for (const section of ["kultura-radar", "misljenja", "sport"]) {
    const url = `https://radar.nova.rs/${section}/tekst/`;
    assert.equal(addNews(base, [{ ...reports[1], url }], 1).added.length, 0);
  }
  for (const report of reports) {
    const title = "Fudbaleri odigrali poslednju utakmicu sezone";
    assert.equal(addNews(base, [{ ...report, title }], 1).added.length, 0);
  }
});

test("REM coverage enters the standard feed without another domestic keyword", () => {
  const include = compileTopics({
    РЕМ: {
      mode: "include",
    },
  });
  for (const title of [
    "REM izrekao opomenu televiziji",
    "Нова седница Савета РЕМ-а",
    "Позив Регулаторног тела за електронске медије",
    "Пријава упућена РЕМу због програма",
  ]) {
    const { data } = addNews({}, [{ ...candidate, title }], 0, include);
    assert.equal(stories(data).length, 1, title);
  }
  assert.equal(include("remont pruge"), undefined);
});

test("only approved domains and paths, no lookalikes or active URLs", () => {
  assert.deepEqual(Object.keys(sources).map(Number), [
    ...Array.from({ length: 20 }, (_, i) => i + 1),
    22,
    26,
    27,
    29,
    50,
    51,
    ...Array.from({ length: 9 }, (_, i) => i + 52),
  ]);
  for (const href of [
    "javascript:alert(1)",
    "https://nin.rs.evil.org/politika/a",
    "https://nin.rs@evil.org/politika/a",
    "https://nin.rs/svet/test",
    "https://nin.rs:89/politika/a",
  ])
    assert.equal(articleURL(href, sources[8]), undefined);
  assert.equal(
    articleURL(candidate.url + "?utm_medium=test#x", sources[8]),
    candidate.url,
  );
});

test("only fresh dated feed items use Serbian time; no channel time fallback", () => {
  const item = (date: string) =>
    "<item><title>" +
    candidate.title +
    "</title><link>" +
    candidate.url +
    "</link><pubDate>" +
    date +
    "</pubDate></item>";
  const xml =
    "<rss><channel>" +
    [
      "Tue, 15 Dec 2026 13:20:00 GMT",
      "Wed, 16 Dec 2026 13:20:00 GMT",
      "",
      "invalid",
      "Mon, 14 Dec 2026 10:00:00 GMT",
    ]
      .map(item)
      .join("") +
    "</channel></rss>";
  assert.deepEqual(parseNews(sources[8], xml, now), [candidate]);
  assert.throws(() => parseNews(sources[8], "<html>Blocked</html>", now));
  const card =
    '<div class="content-items"><div class="item-date">Београд, 15. децембар 2026.</div><h1 class="press-title"><a href="/vest/123/name.php">Саопштење Владе Србије</a></h1></div>';
  const official = parseNews(sources[1], card, now);
  assert.equal(official[0].date, "2026-12-15");
  assert.equal(official[0].time, undefined);
});

test("RTV politics uses the original Serbian publication time, not the edit time", () => {
  const source = sources[22];
  const card = (stamp: string, url = "/sr_ci/politika/vest_123.html") =>
    `<div class="card-block"><small class="text-muted">${stamp}</small>
      <h2 class="card-title"><a href="${url}">Седница Владе Србије</a></h2></div>`;
  const closing = new Date("2026-12-15T23:15:00Z");
  const html = [
    card("15. децембар 2026. | 20:45 → 23:20"),
    card("15. децембар 2026. | 11:24 → 23:15"),
    card("16. децембар 2026. | 00:16"),
    card("16. децембар 2026. | 00:01", "/sr_ci/sport/test.html"),
    card(
      "16. децембар 2026. | 00:01",
      "https://example.org/sr_ci/politika/x.html",
    ),
    card("16. децембар 2026. | 25:00"),
  ].join("");
  assert.deepEqual(parseNews(source, html, closing), [
    {
      name: "РТВ",
      url: "https://www.rtv.rs/sr_ci/politika/vest_123.html",
      title: "Седница Владе Србије",
      date: "2026-12-15",
      time: "20:45",
    },
  ]);
  const summer = new Date("2026-07-04T22:15Z");
  assert.equal(
    parseNews(source, card("5. јул 2026. | 00:12"), summer)[0].time,
    "00:12",
  );
  assert.equal(
    parseNews(
      source,
      card("29. март 2026. | 02:15"),
      new Date("2026-03-29T06:00Z"),
    ).length,
    0,
  );
});

test("publishing keeps existing reports, filters unrelated items and deduplicates", () => {
  assert.equal(
    cyrillic("Njegoš, Ljubičica, Džak i Đorđe"),
    "Његош, Љубичица, Џак и Ђорђе",
  );
  const initial = {
    "2026-12-14": [
      {
        headline: "Ранија вест",
        sources: [{ url: "https://example.org/", label: "Пример" }],
      },
    ],
  };
  const { data, added } = addNews(initial, [
    candidate,
    {
      ...candidate,
      url: candidate.url + "2",
      title:
        "Skupština Beograda raspravlja o rebalansu budžeta za sledeću godinu",
    },
    {
      ...candidate,
      url: candidate.url + "3",
      title: "Parlament Finske odobrio promenu ustava",
    },
  ]);
  assert.equal(added.length, 1);
  assert.equal(addNews(data, [candidate]).added.length, 0);
  assert.deepEqual(data["2026-12-14"], initial["2026-12-14"]);
  assert.equal(data[candidate.date][0].automatic, true);
  const first = stories(data)[0];
  assert.deepEqual(first.topics, ["Скупштина"]);
  assert.equal(age(first, localClock(now)), 40);
});

test("a student post needs a standalone list signature; a mention or quotation is insufficient", () => {
  const entry = {
    ...candidate,
    name: sources[51].name,
    title: "Саопштење поводом избора",
    url: "https://studenti.org.rs/vesti/test/",
  };
  const page = (end: string) =>
    "<main><article><h1>" +
    entry.title +
    '</h1><a href="https://x.com/studentblokade/status/123">X</a><a href="https://instagram.com/other/p/abc/">Instagram</a>' +
    end +
    "</article></main>";
  for (const end of [
    "<p>Студенти у блокади</p>",
    "<p>Пише Студентска листа</p>",
    "<blockquote><p>Студентска листа</p></blockquote>",
  ])
    assert.equal(studentStatement(entry, page(end)), undefined);
  const post = studentStatement(entry, page("<p>Студентска листа</p>"))!;
  assert.equal(post.social?.length, 1);
  const existing = addNews({}, [candidate]).data;
  assert.equal(addNews(existing, [entry]).added.length, 0);
  assert.equal(addNews({}, [post]).added.length, 1);
});

test("all matching links survive retries and source-only updates", () => {
  const more = {
    ...candidate,
    name: "РТС",
    url: "https://www.rts.rs/vesti/politika/123456/a.html",
  };
  const later = {
    ...candidate,
    name: "Бета",
    url: "https://beta.rs/content/2211-a",
    title: "Скупштина Београда расправља о ребалансу буџета за следећу годину",
  };
  const first = addNews({}, [candidate, more]);
  assert.equal(first.added.length, 1);
  const next = addNews(first.data, [
    later,
    more,
    { ...more, url: more.url.replace("a.html", "b.html") },
  ]);
  assert.equal(next.added.length, 0);
  assert.equal(next.attached.length, 1);
  assert.deepEqual(
    next.data[candidate.date][0].sources.map((s) => s.url),
    [candidate.url, more.url, later.url],
  );
  assert.deepEqual(
    addNews(next.data, [candidate, more, later]).data,
    next.data,
  );
  assert.equal(first.data[candidate.date][0].sources.length, 2);
});
test("same-day quoted statements merge across scans and keep each source time", () => {
  const items = [
    "Вучић: Никада ме неће убедити да се у Баричу није догодило ништа чудно",
    'Vučić: Nešto čudno se dogodilo u fabrici "Prva iskra", posledice će osetiti i druge fabrike namenske industrije',
    "Вучић: Шта год показале истраге никада ме неће убедити да се у Баричу није догодило нешто чудно",
  ].map((title, i) => ({
    ...candidate,
    title,
    time: ["16:21", "16:37", "16:52"][i],
    url: candidate.url + i,
  }));
  for (const order of [items, items.toReversed()]) {
    const first = addNews({}, [order[0]]);
    const next = addNews(first.data, order);
    assert.equal(next.attached.length, 2);
    const rows = next.data[candidate.date];
    assert.equal(rows.length, 1);
    assert.equal(rows[0].reportedAt, order[0].time);
    assert.deepEqual(
      rows[0].sources.map((s) => s.url),
      order.map((s) => s.url),
    );
    assert.deepEqual(
      rows[0].sources.slice(1).map((s) => s.reportedAt),
      order.slice(1).map((s) => s.time),
    );
    assert.deepEqual(addNews(next.data, items).data, next.data);
  }
});

test("a longer attribution with the same leading statement joins the shorter version", () => {
  const title = "Вучић: Завршена обнова железничке станице у Београду";
  const result = addNews({}, [
    { ...candidate, title },
    {
      ...candidate,
      title: title + ", први путници већ су стигли на пероне из целе земље",
      url: candidate.url + "2",
    },
  ]);
  assert.equal(result.attached.length, 1);
  assert.equal(result.data[candidate.date].length, 1);
});

test("quoted statements keep different speakers, denials and separate developments apart", () => {
  const quote = "Вучић: У Баричу се догодило нешто чудно";
  const original = addNews({}, [{ ...candidate, title: quote }]);
  assert.equal(original.added.length, 1);
  for (const title of [
    quote.replace("Вучић", "Министарство одбране"),
    "Вучић: У Баричу се није догодило ништа чудно",
    "Вучић: У Баричу је почела истрага о несрећи",
    quote + ", ухапшена су два радника",
  ]) {
    const result = addNews(original.data, [
      { ...candidate, url: candidate.url + "2", title },
    ]);
    assert.equal(result.attached.length, 0, title);
  }
});

test("no automatic merge of different actions or amounts", () => {
  const items = [
    "Предложен буџет града Београда од 500 милиона динара",
    "Усвојен буџет града Београда од 500 милиона динара",
    "Усвојен буџет града Београда од 600 милиона динара",
  ].map((title, i) => ({ ...candidate, title, url: candidate.url + i }));
  assert.equal(addNews({}, items).added.length, 3);
});

const manual = {
  headline: "Ручно унета вест",
  sources: [{ url: candidate.url, label: candidate.name }],
};
const auto = {
  ...manual,
  automatic: true as const,
  headline: "Скупштина Београда сутра о буџету",
};
test("60 local dates including today, cleanup only in the morning, durable exceptions and no empty days", () => {
  const input = timelineSchema.parse({
    "2025-01-01": [
      manual,
      { ...auto, historical: true, headline: "Преломни догађај" },
      auto,
    ],
    "2026-10-15": [auto],
    "2026-10-16": [auto],
    "2026-10-17": [auto],
  });
  for (const now of ["2026-12-15T06:54Z", "2026-12-15T11:00Z"])
    assert.equal(cleanArchive(input, new Date(now)).removed, 0);
  const now = new Date("2026-12-15T06:55Z");
  const result = cleanArchive(input, now);
  assert.equal(result.cutoff, "2026-10-16");
  assert.equal(result.removed, 3);
  assert.deepEqual(Object.keys(result.data), ["2025-01-01", "2026-10-17"]);
  assert.deepEqual(result.data["2025-01-01"], input["2025-01-01"].slice(0, 2));
  assert.equal(cleanArchive(result.data, now).removed, 0);
  assert.equal(
    cleanArchive(input, new Date("2026-04-01T06:00Z")).cutoff,
    "2026-01-31",
  );
  assert.throws(() => cleanArchive({ "2026-10-15": [auto] }, now));
});
test("pre-editor milestones are protected even without model access", () => {
  for (const headline of [
    "РИК објавио коначне резултате избора",
    "Изабрана нова Влада Србије",
    "Министар поднео оставку",
    "Масовни протест студената у Београду",
    "Ухапшен бивши министар због корупције",
    "Скупштина усвојила закон о образовању",
  ]) {
    assert.ok(isMilestone({ ...auto, headline }), headline);
    const result = cleanArchive(
      { "2025-01-01": [{ ...auto, headline }] },
      new Date("2026-12-15T07:30Z"),
    );
    assert.equal(result.data["2025-01-01"][0].historical, true);
  }
  assert.equal(isMilestone(auto), false);
});

test("ethnicity alone cannot qualify a foreign report, but a Serbian response can", () => {
  const foreign = {
    ...candidate,
    title:
      "Plenković najavio smenu ministra zbog izjave o porodici srpske nacionalnosti",
    description: "Премијер Хрватске најавио је смену министра.",
  };
  const baseline = {
    [candidate.date]: [
      {
        headline: "Ранија вест",
        sources: [{ label: "Извор", url: "https://example.org/story" }],
      },
    ],
  };
  assert.equal(addNews(baseline, [foreign], 3).added.length, 0);
  assert.equal(
    addNews(
      baseline,
      [
        {
          ...foreign,
          description:
            "Министарство спољних послова Србије реаговало је на најаву.",
        },
      ],
      3,
    ).added[0].reviewOnly,
    true,
  );
});

test("collector exclusions win and default restores normal filtering", () => {
  const match = compileTopics({
    РЕМ: { mode: "include" },
    "Јавни сервис": { mode: "exclude" },
    РИК: { mode: "default" },
  });
  assert.equal(match("rem i javni servis")?.mode, "exclude");
  const title = "Влада Србије о буџету за јавни сервис";
  assert.equal(
    addNews(
      addNews({}, [candidate]).data,
      [{ ...candidate, url: candidate.url + "2", title }],
      30,
      match,
    ).added.length,
    0,
  );
  assert.equal(match("rik"), undefined);
  assert.equal(match("remont"), undefined);
});

test("an excluded built-in topic blocks even a standard headline", () => {
  const match = compileTopics({ "Скупштина и посланици": { mode: "exclude" } });
  assert.equal(match("skupstina beograda")?.mode, "exclude");
  assert.equal(match("poslanici glasaju")?.mode, "exclude");
});

test("topic names alone cover common Serbian case forms and whole phrases", () => {
  const match = compileTopics({
    "Народна банка Србије": { mode: "include" },
    "Нови Сад": { mode: "include" },
    Универзитет: { mode: "include" },
    "Александар Вучић": { mode: "include" },
    РТС: { mode: "exclude" },
  });
  assert.equal(match("odluka narodne banke srbije")?.mode, "include");
  assert.equal(match("izjava aleksandra vucica")?.mode, "include");
  assert.equal(match("u novom sadu")?.mode, "include");
  assert.equal(match("na univerzitetima")?.mode, "include");
  assert.equal(match("odluka rtsa")?.mode, "exclude");
  assert.equal(match("univerzitetska biblioteka"), undefined);
  assert.equal(match("u novom zakonu"), undefined);
});
test("timed broadcast bans match by decision even with a reason and passive voice", () => {
  const title =
    "Савет РЕМ-а забранио Пинку емитовања Националног дневника три дана";
  const passive =
    "Пинку на три дана забрањено емитовање Националног дневника због преношења Вучићевог говора";
  function collect(first: string, next: string) {
    return addNews(
      {
        [candidate.date]: [
          {
            headline: first,
            automatic: true,
            sources: [{ label: "РТС", url: candidate.url }],
          },
        ],
      },
      [{ ...candidate, title: next, url: candidate.url + "2" }],
    );
  }
  for (const [a, b] of [
    [title, passive],
    [passive, title],
    [
      title,
      "Савет РЕМ-а забранио ТВ Пинк да емитује Национални дневник 3 дана",
    ],
  ]) {
    const result = collect(a, b);
    assert.equal(result.attached.length, 1);
    assert.equal(result.data[candidate.date].length, 1);
    assert.equal(result.data[candidate.date][0].sources.length, 2);
  }
  for (const other of [
    title.replace("Пинку", "РТС-у"),
    title.replace("три", "пет"),
    title.replace("Националног", "Вечерњег"),
    "Жалба на одлуку: " + title,
  ]) {
    assert.equal(collect(title, other).attached.length, 0, other);
  }
});

test("emergency reports at public facilities enter the domestic news scan", () => {
  for (const title of [
    "Manji požar na trafo-stanici u krugu Krušika",
    "VIDEO: Izbio manji požar na trafostanici u Krušiku",
    "Požar u fabrici &quot;Krušik&quot; u Valjevu, vatrogasci na terenu",
    'Кратак спој на трафо-станици у близини фабрике "Крушик", ватрогасци нису морали да интервенишу',
    "Eksplozija u industrijskoj zoni u Kovinu",
    "У Нишу због поплаве евакуисани становници насеља",
    "Požar u bolnici u Novom Sadu",
  ]) {
    const result = addNews({}, [{ ...candidate, title }]);
    assert.equal(result.added.length, 1, title);
    assert.doesNotMatch(result.data[candidate.date][0].headline, /куот/);
  }
});
test("emergency routing respects exclusions, unrelated fires and uncertain location", () => {
  const base = addNews({}, [candidate]).data;
  const incoming = { ...candidate, url: candidate.url + "-other" };
  for (const title of [
    "Пожар у стану у Ваљеву, мања материјална штета",
    "Вежба евакуације у фабрици у Ваљеву",
    "Пожар у фабрици у Немачкој",
    "Фабрика Крушик представила план производње",
  ]) {
    assert.equal(
      addNews(base, [{ ...incoming, title }], 30).added.length,
      0,
      title,
    );
  }
  const title = "Пожар у индустријској зони, евакуисано насеље";
  assert.equal(
    addNews(base, [{ ...incoming, title }], 30).added[0].reviewOnly,
    true,
  );
  assert.equal(
    addNews(
      base,
      [{ ...incoming, title: "Пожар у фабрици Крушик у Ваљеву" }],
      30,
      compileTopics({ Крушик: { mode: "exclude" } }),
    ).added.length,
    0,
  );
});

test("major emergencies and response measures qualify while sports and promotions stay out", () => {
  const initial = addNews({}, [candidate]).data;
  const source = { ...candidate, url: candidate.url + "-additional" };
  for (const title of [
    "Густ црни дим у индустријској зони код Ковина, запалило се складиште гума",
    "Ковин најавио ванредну контролу квалитета ваздуха због пожара",
    "После експлозија у Баричу воће и поврће потенцијално контаминирани",
    "Град Београд отворио телефонску линију за смештај угрожених из Барича",
  ])
    assert.equal(
      addNews(initial, [{ ...source, title }]).added.length,
      1,
      title,
    );
  for (const title of [
    "Влада Србије честитала ватерполистима освајање титуле",
    "Евролига у Београду, одржана седница управе",
    "Srbija domaćin finala rukometnog prvenstva",
    "Лига шампиона у Београду, познат резултат меча",
    "Избор победника ријалитија у Србији",
    "Nagradna igra za posetioce fabrike u Valjevu",
    "Хороскоп за грађане Србије после избора",
  ])
    assert.equal(
      addNews(initial, [{ ...source, title }], 30, () => ({
        mode: "include",
        pattern: /.*/,
        name: "Све",
      })).added.length,
      0,
      title,
    );
});

test("additional outlets require public interest and review, except confirmed emergencies", () => {
  const base = addNews({}, [candidate]).data;
  for (const id of [52, 53, 54, 55, 56, 57, 58, 59, 60]) {
    const source = sources[id];
    const entry = {
      ...candidate,
      name: source.name,
      url: new URL("/tekst", source.url).href,
      title: "Uzbunjivač otkrio zloupotrebe u javnoj nabavci u Srbiji",
    };
    assert.equal(addNews(base, [entry]).added.length, 0);
    assert.equal(addNews(base, [entry], 1).added[0]?.reviewOnly, true);
    for (const title of [
      "Predstava večeras u Studentskom klubu u Kosovskoj Mitrovici",
      "Policija uklanja nepropisno parkirana vozila",
      "Fudbaleri Srbije pobedili na utakmici",
      "Koncert u gradskom parku u Subotici",
      "Novogodišnja rasprodaja u centru Niša",
    ]) {
      assert.equal(
        addNews(base, [{ ...entry, title }], 1).added.length,
        0,
        title,
      );
    }
  }
  const incoming = {
    ...candidate,
    name: sources[55].name,
    url: "https://www.juznevesti.com/hronika/pozar/",
    title: "Požar u bolnici u Nišu, evakuisani pacijenti",
  };
  assert.equal(addNews(base, [incoming]).added.length, 1);
  assert.equal(
    addNews(base, [incoming], 1, compileTopics({ Пожар: { mode: "exclude" } }))
      .added.length,
    0,
  );
});

test("date-only reports remain available without inventing a time, and off-topic sections stay out", () => {
  const rss = (url: string, category = "") =>
    `<rss><channel><item><title>Uzbunjivač prijavio korupciju u Srbiji</title><link>${url}</link><category>${category}</category><pubDate>Tue, 15 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>`;
  const feed = rss("https://pistaljka.rs/home/read/1190");
  const [news] = parseNews(sources[52], feed, now);
  assert.equal(news.date, candidate.date);
  assert.equal(news.time, undefined);
  assert.equal(
    parseNews(sources[52], feed, new Date("2026-12-16T16:00Z")).length,
    0,
  );
  const early = new Date("2026-12-15T01:00Z");
  assert.equal(
    parseNews(sources[59], rss("https://autonomija.info/tekst/", "Stav"), early)
      .length,
    0,
  );
  assert.equal(
    parseNews(
      sources[55],
      rss("https://www.juznevesti.com/sport/tekst/"),
      early,
    ).length,
    0,
  );
});

test("new outlets corroborate the same incident before spending a review slot", () => {
  for (const [id, headline, title, description] of [
    [
      56,
      "Туча у Скупштини Косова, Харадинај ударио посланика Самоопредељења",
      "Haradinaj ošamario poslanika Samoopredeljenja, opozicija napustila sednicu",
      "Sukob u Skupštini Kosova",
    ],
    [
      54,
      "Пожар на складишту старих гума у Ковину под контролом",
      "Zapalila se zgrada u Kovinu: Požar u skladištu guma",
      "",
    ],
  ] as const) {
    const entry = {
      ...candidate,
      title,
      description,
      name: sources[id].name,
      url: new URL("/tekst", sources[id].url).href,
    };
    const original = {
      headline,
      ...(id === 56 ? { automatic: true as const } : {}),
      sources: [{ label: "НИН — " + headline, url: candidate.url }],
    };
    const result = addNews({ [candidate.date]: [original] }, [entry]);
    assert.deepEqual(result.attached, [entry]);
    assert.equal(result.added.length, 0);
    assert.equal(result.data[candidate.date][0].sources.length, 2);
    assert.deepEqual(addNews(result.data, [entry], 1).data, result.data);
    if (id === 54) {
      for (const other of [
        title.replace("Kovinu", "Beogradu"),
        title.replace("guma", "hemikalija"),
      ])
        assert.equal(
          addNews({ [candidate.date]: [original] }, [
            { ...entry, title: other },
          ]).attached.length,
          0,
        );
    }
  }
});

test("temporary feed outages retry once without retrying a rate limit or invalid content", async () => {
  for (const [error, expected] of [
    [new TypeError("network"), 2],
    [new Error("HTTP 503"), 2],
    [new Error("HTTP 429"), 1],
    [new Error("Response exceeds size limit"), 1],
  ] as const) {
    let calls = 0;
    await assert.rejects(
      readFeed(
        sources[17],
        async (url) => {
          assert.equal(url, sources[17].url);
          calls++;
          throw error;
        },
        0,
      ),
      error,
    );
    assert.equal(calls, expected);
  }
  let attempt = 0;
  assert.equal(
    await readFeed(
      sources[17],
      async () => {
        if (!attempt++) throw new Error("HTTP 502");
        return "feed";
      },
      0,
    ),
    "feed",
  );
});
