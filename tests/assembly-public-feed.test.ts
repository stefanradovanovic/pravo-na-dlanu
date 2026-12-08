import assert from "node:assert/strict";
import test from "node:test";
import { readPublicFeed } from "../apps/3d/public-feed";

test("the 3D feed rejects writes and only forwards public result parameters", async (t) => {
  const origin = "https://3d.pravonadlanu.com";
  const feed = "/api/assembly-results";
  const query =
    "?term=15&week=42&period=current&close=50&destination=https://elsewhere.test";
  const fetchSpy = t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response('{"lastWindow":{}}', {
        status: 404,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Set-Cookie": "unrelated=1",
        },
      }),
  );
  for (const method of ["POST", "PUT", "OPTIONS"]) {
    const blocked = await readPublicFeed(
      new Request(origin + feed, { method }),
      feed,
    );
    assert.equal(blocked.status, 405);
    assert.equal(blocked.headers.get("Allow"), "GET");
  }
  assert.equal(fetchSpy.mock.callCount(), 0);

  const request = new Request(origin + feed + query, {
    headers: { Cookie: "session=private", Authorization: "Bearer private" },
  });
  const result = await readPublicFeed(request, feed);
  assert.equal(result.status, 404);
  assert.equal(result.headers.get("Content-Type"), "application/json");
  assert.equal(result.headers.get("Cache-Control"), "no-store");
  assert.equal(result.headers.get("Set-Cookie"), null);
  assert.deepEqual(await result.json(), { lastWindow: {} });
  assert.equal(fetchSpy.mock.callCount(), 1);
  const [url, options] = fetchSpy.mock.calls[0].arguments as unknown as [
    URL,
    RequestInit,
  ];
  assert.equal(
    url.href,
    "https://pravonadlanu.com/api/assembly-results?term=15&week=42&period=current&close=50",
  );
  assert.deepEqual(options.headers, { Accept: "application/json" });
  assert.equal(options.redirect, "manual");
});
