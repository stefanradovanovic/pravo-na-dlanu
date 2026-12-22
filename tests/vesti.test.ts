import { test } from "node:test";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import {
  latest,
  renderPage,
  serve,
  sitemap,
  type Context,
} from "../src/lib/vesti-edge";
import { timelineSchema } from "../src/lib/timeline-model";
import { localClock, newsDay, newsPreview, relatedById, stories } from "../src/lib/news";
import { readingLinks, timelineView } from "../src/lib/timeline-view";
import { sources } from "../scripts/news-sources";
import published from "../content/political-timeline.json";

const event = {
  headline: '<script>"&',
  sources: [{ label: "Извор", url: "https://example.org/news" }],
};

test("homepage stories can expand to reports outside the latest ten", () => {
  const older = { ...event, headline: "Обнова железничког моста у Нишу" };
  const data = {
    "2026-12-16": [
      { ...event, headline: "Почела обнова железничког моста у Нишу" },
      ...Array.from({ length: 9 }, (_, i) => ({
        ...event,
        headline: "Вест " + i,
      })),
    ],
    "2026-12-15": [older],
  };
  const preview = newsPreview(data);
  const visible = stories(preview.latest);
  assert.equal(visible.length, 10);
  assert.deepEqual(
    preview.related.get(visible[0].id)?.map((s) => s.headline),
    [older.headline],
  );
  assert.equal(preview.related.size, 1);
});

test("pins reset at 06:00 Serbian time even across DST and month boundaries", () => {
  for (const [instant, expected] of [
    ["2027-01-01T04:59Z","2026-12-31"],
    ["2027-01-01T05:00Z","2027-01-01"],
    ["2026-03-29T03:59Z","2026-03-28"],
    ["2026-03-29T04:00Z","2026-03-29"],
    ["2026-10-25T04:59Z","2026-10-24"],
    ["2026-10-25T05:00Z","2026-10-25"],
  ]) assert.equal(newsDay(localClock(new Date(instant))),expected);
});

test("related news needs more than an isolated word or a shared topic", () => {
  const all = stories({
    "2026-12-16": [
      "Застој у раду ауто-школа: Нема уписа, часова ни испита због проблема у еУправи",
      "Ђуровић о страним радницима у Баричу: Институције имају велики проблем са масовним приливом те радне снаге",
      "Студенти у блокади Саобраћајног факултета и Високе грађевинско-геодетске школе огласили се о изборној победи и мандатима",
      "Проблем школе због недостатка наставника",
      "Protest zbog kvaliteta vazduha u Bariču",
      "Протест у Београду, протест и у Нишу",
      "Побољшава се квалитет ваздуха у околини Барича",
      "Протест радника у Баричу: Синдикати фабрике траже исплату заосталих зарада и побољшање услова рада",
    ].map((headline) => ({ ...event, headline })),
  });
  const related = relatedById(all);
  assert.equal(related.has(all[0].id), false);
  assert.deepEqual(related.get(all[4].id), [all[6]]);
});
const data = timelineSchema.parse({
  "2027-01-01": [event],
  "2026-12-31": [{ ...event, headline: "Архива" }],
});
const shell =
  '<title>Вести | Право на длану</title><div id="hronologija">old</div><span hidden="" id="timeline-end"></span>';
function context(path = "/vesti", checked = Date.now()) {
  let value = JSON.stringify({ data, checked });
  return {
    request: new Request("https://pravonadlanu.com" + path),
    env: {
      VESTI: {
        get: async () => value,
        put: async (_: string, v: string) => {
          value = v;
        },
      },
      ASSETS: { fetch: async () => new Response(shell) },
    },
    next: async () => new Response("fallback"),
    waitUntil: () => {},
  } satisfies Context;
}
test("published and configured sources have local icons", () => {
  const urls = new Set(Object.values(sources).map((s) => s.url));
  for (const report of Object.values(published).flat()) {
    for (const source of report.sources) urls.add(source.url);
  }
  for (const url of urls) {
    const html = readingLinks([{ label: "Извор", url }]);
    const icon = html.match(/<img src="(\/news-icons\/[^"]+)"/)?.[1];
    assert.ok(icon && existsSync("public" + icon), url);
  }
});

test("each story links each publisher once and keeps every article in print", () => {
  const reports = timelineSchema.parse({
    "2026-12-15": [
      {
        ...event,
        sources: [
          { label: 'РТС — "Први"', url: "https://www.rts.rs/1" },
          { label: "РТС · Други", url: "https://www.rts.rs/2" },
          { label: "Саопштење", url: "https://example.org/3" },
          { label: "Ртс — Трећи", url: "https://www.rts.rs/4" },
        ],
      },
    ],
  });
  const { html } = timelineView(reports, "")!;
  assert.doesNotMatch(html, /Прочитајте вест/);
  assert.match(html, /<img src="\/news-icons\/rts.rs.png" alt=""/);
  assert.equal(html.match(/<img/g)?.length, 1);
  assert.doesNotMatch(
    timelineView(reports, "stampa")!.html,
    /<img|Прочитајте вест/,
  );
  assert.match(html, /title="РТС — &quot;Први&quot;".*?>РТС<\/a>/);
  assert.match(html, /href="https:\/\/www\.rts\.rs\/1"/);
  assert.doesNotMatch(html, /Други|Трећи/);
  assert.match(html, />Саопштење<\/a>/);
  assert.match(timelineView(reports, "stampa")!.html, />РТС · Други<\/a>/);
  assert.match(timelineView(reports, "stampa")!.html, />Ртс — Трећи<\/a>/);
});

test("estimates sort with publication times and remain visibly distinct", () => {
  const estimate = { ...event, estimatedEventTime: "23:40" };
  const reports = timelineSchema.parse({
    "2026-12-15": [event, { ...event, reportedAt: "21:15" }, estimate],
  });
  const { html } = timelineView(reports, "")!;
  assert.match(html, /≈23:40.*21:15.*—:—/);
  assert.doesNotMatch(html, /datetime="23:40"/);
  for (const invalid of [
    { ...estimate, reportedAt: "21:15" },
    { ...estimate, estimatedEventTime: "25:00" },
  ]) {
    assert.throws(() => timelineSchema.parse({ "2026-12-15": [invalid] }));
  }
});

test("hour headings appear only at changes within each day in the feed and print archive", () => {
  const reports = timelineSchema.parse({
    "2026-12-15": [
      event,
      { ...event, reportedAt: "20:10" },
      { ...event, estimatedEventTime: "20:55" },
      { ...event, reportedAt: "00:01" },
    ],
    "2026-12-14": [{ ...event, reportedAt: "00:40" }],
  });
  for (const selection of ["", "stampa"]) {
    const { html } = timelineView(reports, selection)!;
    assert.deepEqual(
      Array.from(
        html.matchAll(/class="timeline-hour">(?:<span>)?([^<]+)/g),
        (m) => m[1],
      ),
      ["00ч", "Без наведеног времена"],
    );
    assert.match(html, /Уторак, 15. децембар 2026\./);
    assert.match(html, /≈20:55.*20:10.*00ч.*00:01/);
  }
});

test("every report has a time slot without inventing midnight for missing times", () => {
  const reports = timelineSchema.parse({
    "2026-12-15": [event, { ...event, reportedAt: "00:00" }],
  });
  const { html } = timelineView(reports, "")!;
  assert.equal(html.match(/class="timeline-time"/g)?.length, 2);
  assert.equal(html.match(/datetime="00:00"/g)?.length, 1);
  assert.match(html, /—:—/);
  assert.match(html, /Време објаве није познато/);
});

test("approved chronology is valid and has no duplicate headlines per day", () => {
  for (const reports of Object.values(timelineSchema.parse(published)))
    assert.equal(new Set(reports.map((r) => r.headline)).size, reports.length);
});
test("archive rolls over, print includes both months and sources stay inert", async () => {
  const html = await (await serve(context())).text();
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<h4>Архива|old/);
  assert.match(html, /href="\/vesti\/2026-12"/);
  const archive = await (await serve(context("/vesti/2026-12"))).text();
  assert.match(archive, /Децембар 2026/);
  assert.match(archive, /Архива/);
  assert.equal((await serve(context("/vesti/2027-01"))).status, 302);
  assert.equal((await serve(context("/vesti/2025-05"))).status, 404);
  assert.equal(timelineView(data, "stampa")!.items.length, 2);
  assert.match(sitemap("<urlset></urlset>", data), /vesti\/2026-12/);
  assert.throws(() => renderPage("", timelineView(data, "")!));
  assert.throws(() =>
    timelineSchema.parse({
      "2026-12-31": [
        { ...event, sources: [{ label: "url", url: "javascript:alert(1)" }] },
      ],
    }),
  );
});
test("invalid refresh keeps last good snapshot and corrections replace it", async () => {
  const ctx = context("/vesti", 0);
  assert.deepEqual(await latest(ctx, async () => Response.json({})), data);
  const corrected = { "2027-01-01": [{ ...event, headline: "Исправка" }] };
  assert.deepEqual(
    await latest(ctx, async () => Response.json(corrected)),
    corrected,
  );
  assert.deepEqual(
    await latest(ctx, async () => {
      throw Error();
    }),
    corrected,
  );
});

test("public news status only exposes the verified completion time", async () => {
  const ctx = context("/vesti/status.json");
  assert.deepEqual(await (await serve(ctx)).json(), { completed: null });
  const completed = Date.now() - 5000;
  ctx.env.VESTI.get = async () => JSON.stringify({ slot: 7, completed });
  assert.deepEqual(await (await serve(ctx)).json(), { completed });
  ctx.env.VESTI.get = async () =>
    JSON.stringify({ completed: Date.now() + 100000 });
  assert.deepEqual(await (await serve(ctx)).json(), { completed: null });
  ctx.env.VESTI.get = async () => {
    throw Error("offline");
  };
  assert.equal((await serve(ctx)).status, 503);
});

test("a published edition invalidates a fresh snapshot", async () => {
  const ctx: Context = context("/vesti/status.json");
  const changed = Date.now() - 1000;
  const get = ctx.env.VESTI!.get;
  ctx.env.VESTI!.get = async (key) =>
    key === "vesti-changed-v1" ? String(changed) : get(key);
  assert.deepEqual(await (await serve(ctx)).json(), {
    completed: null,
    changed,
  });
  let reads = 0;
  const read: typeof fetch = async (url) => {
    reads++;
    assert.ok(String(url).endsWith("&edition=" + changed));
    return Response.json(data);
  };
  await latest(ctx, read);
  await latest(ctx, read);
  assert.equal(reads, 1);
});

function testCache(t: import("node:test").TestContext) {
  const responses = new Map<string, Response>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "caches");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "caches", original);
    else Reflect.deleteProperty(globalThis, "caches");
  });
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        match: async (k: Request) => responses.get(k.url)?.clone(),
        put: async (k: Request, v: Response) => {
          responses.set(k.url, v);
        },
      },
    },
  });
  return responses;
}

test("edge cache shares status across queries and reader headers", async (t) => {
  const ctx: Context = context("/vesti/status.json");
  const responses = testCache(t);
  let reads = 0;
  ctx.env.VESTI!.get = async () => {
    reads++;
    return null;
  };
  await serve(ctx);
  assert.equal(reads, 3);
  const headers = {
    "Sec-Fetch-Site": "same-origin",
    "X-Vesti-Reader": "visible",
  };
  ctx.request = new Request(ctx.request.url + "?a=1", { headers });
  const response = await serve(ctx);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=90");
  assert.equal(responses.size, 1);
  assert.equal(reads, 3);
  const initial = reads;
  ctx.request = new Request(ctx.request.url + "2", { headers });
  await serve(ctx);
  assert.equal(reads, initial);
});

test("HTML and feed identify the same published edition for live recovery", async () => {
  const version = Date.now() - 1000;
  const ctx: Context = context();
  ctx.env.VESTI!.get = async (key) =>
    key === "vesti-changed-v1"
      ? String(version)
      : JSON.stringify({ checked: Date.now(), data, version });
  assert.ok(
    (await (await serve(ctx)).text()).includes(
      "&quot;version&quot;:" + version,
    ),
  );
  ctx.request = new Request("https://pravonadlanu.com/vesti/feed.json");
  assert.equal(
    (await serve(ctx)).headers.get("X-Vesti-Edition"),
    String(version),
  );
});

test("the full feed shares one edge entry and bypasses old editions without caching stale retries", async (t) => {
  const responses = testCache(t);
  const ctx: Context = context("/vesti/feed.json");
  let version = Date.now() - 5000,
    reads = 0;
  ctx.env.VESTI!.get = async (key) => {
    reads++;
    return key === "vesti-changed-v1"
      ? String(version)
      : JSON.stringify({ data, checked: Date.now(), version });
  };
  const first = await serve(ctx);
  assert.equal(first.headers.get("X-Vesti-Cache"), "MISS");
  assert.equal(first.headers.get("Cache-Control"), "private, no-store");
  assert.equal(
    responses.get(ctx.request.url)?.headers.get("Cache-Control"),
    "public, max-age=60",
  );
  ctx.request = new Request(ctx.request.url + "?random=1");
  const hit = await serve(ctx);
  assert.equal(hit.headers.get("X-Vesti-Cache"), "HIT");
  assert.equal(hit.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(await hit.json(), data);
  assert.equal(reads, 2);
  ctx.request = new Request(ctx.request.url, {
    headers: { "X-Vesti-Min-Edition": String(version + 1) },
  });
  assert.equal((await serve(ctx)).headers.get("X-Vesti-Cache"), "MISS");
  version++;
  assert.equal(
    (await serve(ctx)).headers.get("X-Vesti-Edition"),
    String(version),
  );
  assert.equal((await serve(ctx)).headers.get("X-Vesti-Cache"), "HIT");
  assert.equal(reads, 6);
  assert.equal(responses.size, 1);
});

test("fresh page loads use the exact published commit and expose editorial fallback separately", async () => {
  const ctx: Context = context();
  const changed = Date.now() - 1000;
  const sha = "a".repeat(40);
  const health = { checked: changed, editor: "fallback", unavailable: 1 };
  const get = ctx.env.VESTI!.get;
  ctx.env.VESTI!.getWithMetadata = async () => ({
    value: String(changed),
    metadata: { commit: sha },
  });
  ctx.env.VESTI!.get = async (key) =>
    key === "vesti-health-v1"
      ? JSON.stringify({ ...health, private: "omit" })
      : get(key);
  await latest(ctx, async (url) => {
    assert.ok(
      String(url).includes("/" + sha + "/content/political-timeline.json"),
    );
    return Response.json(data);
  });
  ctx.request = new Request("https://pravonadlanu.com/vesti/status.json");
  assert.deepEqual((await (await serve(ctx)).json()).health, health);
});
