import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

test("the voter handoff is private, uncached and limited to the 3D parent", async () => {
  const result = await build({
    entryPoints: ["analytics/assembly-voter.mjs"],
    bundle: true,
    write: false,
    format: "esm",
    loader: { ".html": "text" },
  });
  const { voterIdentityResponse } = await import(
    "data:text/javascript;base64," +
      Buffer.from(result.outputFiles[0].contents).toString("base64")
  );
  const response = voterIdentityResponse(
    new Request("https://pravonadlanu.com/api/assembly-voter"),
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const html = await response.text();
  const nonce = html.match(/nonce="([^"]+)"/)?.[1];
  assert.ok(nonce);
  assert.ok(
    response.headers
      .get("Content-Security-Policy")
      .includes("script-src 'nonce-" + nonce + "'"),
  );
  assert.ok(
    response.headers
      .get("Content-Security-Policy")
      .includes("frame-ancestors https://3d.pravonadlanu.com;"),
  );
  assert.equal(
    voterIdentityResponse(
      new Request("https://pravonadlanu.com/api/assembly-voter", {
        method: "POST",
      }),
    ).status,
    405,
  );
  const dom = new JSDOM(html, {
    url: "https://pravonadlanu.com/api/assembly-voter",
    runScripts: "outside-only",
  });
  const credential = crypto.randomUUID();
  dom.window.localStorage.setItem("assembly-rating-guest", credential);
  const messages: { message: { credential: string }; origin: string }[] = [];
  dom.window.postMessage = (message, origin) => {
    messages.push({ message, origin: String(origin) });
  };
  dom.window.eval(dom.window.document.querySelector("script")!.textContent!);
  const requestId = crypto.randomUUID();
  for (const origin of ["https://example.org", "https://3d.pravonadlanu.com"]) {
    const message = new dom.window.MessageEvent("message", {
      origin,
      data: {
        type: "assembly-voter-request",
        requestId,
        credential: crypto.randomUUID(),
      },
    });
    Object.defineProperty(message, "source", { value: dom.window });
    dom.window.dispatchEvent(message);
    await Promise.resolve();
  }
  assert.equal(messages.length, 1);
  assert.equal(messages[0].origin, "https://3d.pravonadlanu.com");
  assert.equal(messages[0].message.credential, credential);
  assert.equal(
    dom.window.localStorage.getItem("assembly-rating-guest"),
    credential,
  );
  dom.window.close();
});
