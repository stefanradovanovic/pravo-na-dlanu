import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { dispatchNews } from "../scripts/news-worker.mjs";
import { readFileSync } from "node:fs";

test("the UTC timer dispatches 16 local slots and one morning review, even on DST changes", async () => {
  const config = JSON.parse(readFileSync("scripts/wrangler.jsonc", "utf8"));
  assert.deepEqual(config.triggers.crons, ["0 6-22 * * *"]);
  for (const [day, first] of [
    ["2026-01-07", 7],
    ["2026-07-04", 6],
    ["2026-03-29", 6],
    ["2026-10-25", 7],
  ] as const) {
    const slots: number[] = [];
    for (let h = 6; h <= 22; h++) {
      await dispatchNews(
        Date.parse(day + "T00:00Z") + h * 3600000,
        "test",
        async (url, init) => {
          assert.equal(
            String(url),
            "https://api.github.com/repos/stefanradovanovic/pravo-na-dlanu/actions/workflows/hourly-news.yml/dispatches",
          );
          assert.equal(init?.method, "POST");
          assert.equal(init?.redirect, "error");
          assert.equal(
            new Headers(init?.headers).get("authorization"),
            "Bearer test",
          );
          assert.deepEqual(JSON.parse(String(init?.body)), {
            ref: "master",
            inputs: { publish: true, timer: true, reconcile: h === first },
          });
          slots.push(h);
          return new Response(null, { status: 204 });
        },
      );
    }
    assert.deepEqual(
      slots,
      Array.from({ length: 16 }, (_, i) => first + i),
    );
  }
});
test("dispatch failures are visible and there is no public trigger", async () => {
  const t = Date.parse("2026-12-15T07:00Z");
  await assert.rejects(dispatchNews(t, undefined), /Missing/);
  await assert.rejects(
    dispatchNews(t, "test", async () => new Response(null, { status: 403 })),
    /HTTP 403/,
  );
  const result = await worker.fetch(
    new Request("https://example.test/dispatch", { method: "POST" }),
    {},
  );
  assert.equal(result.status, 404);
});
