import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addNews,
  articleURL,
  cyrillic,
  parseNews,
  studentStatement,
} from "../scripts/news-publisher";
import { sources } from "../scripts/news-sources";
import { stories, age, localClock } from "../src/lib/news";

const now = new Date("2026-12-15T14:00:00Z");
const candidate = {
  name: "НИН",
  url: "https://nin.rs/politika/vesti/123/test",
  title: "Skupština Beograda o rebalansu budžeta za narednu godinu",
  date: "2026-12-15",
  time: "14:20",
};

test("only approved domains and paths, no lookalikes or active URLs", () => {
  assert.deepEqual(Object.keys(sources).map(Number), [
    ...Array.from({ length: 20 }, (_, i) => i + 1),
    22,
    26,
    27,
    29,
    50,
    51,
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
