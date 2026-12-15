import { test } from "node:test";
import assert from "node:assert/strict";
import {
  latest,
  renderPage,
  serve,
  sitemap,
  type Context,
} from "../src/lib/vesti-edge";
import { timelineSchema } from "../src/lib/timeline-model";
import { timelineView } from "../src/lib/timeline-view";
import published from "../content/political-timeline.json";

const event = {
  headline: '<script>"&',
  sources: [{ label: "Извор", url: "https://example.org/news" }],
};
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
