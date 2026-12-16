import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deliver,
  generateKeys,
  validSubscription,
} from "../scripts/news-notifications.mjs";
import { publicationPatch } from "../scripts/news-patch.mjs";

test("publication diffs ignore source changes and existing headlines", () => {
  const before = { "2026-12-16": [{ headline: "old" }] };
  const after = {
    "2026-12-16": [{ headline: "new" }, { headline: "old", summary: "edited" }],
  };
  assert.deepEqual(publicationPatch(before, after).additions, {
    "2026-12-16": [0],
  });
});

test("push uses encrypted delivery once per matching device and propagates expiry", async () => {
  const vapid = await generateKeys();
  const { publicKey } = await generateKeys();
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/test",
    keys: { p256dh: publicKey, auth: Buffer.alloc(16).toString("base64url") },
  };
  assert.ok(validSubscription(subscription));
  assert.ok(
    !validSubscription({ ...subscription, endpoint: "https://example.org/" }),
  );
  const device = { subscription, topics: ["Влада", "Избори"] };
  const item = {
    id: "vest-2026-12-16-test",
    headline: "Нова вест",
    topics: device.topics,
  };
  let sends = 0;
  const send: typeof fetch = async (url, options) => {
    sends++;
    assert.equal(url, subscription.endpoint);
    assert.equal(options?.redirect, "error");
    assert.equal(
      new Headers(options?.headers).get("Content-Encoding"),
      "aes128gcm",
    );
    assert.ok(
      !Buffer.from(options?.body as ArrayBuffer).includes(item.headline),
    );
    return new Response(null, { status: 410 });
  };
  await deliver(vapid, device, [{ ...item, topics: ["Протести"] }], send);
  assert.equal(sends, 0);
  assert.equal(
    await deliver(vapid, device, [item, { ...item, id: "second" }], send),
    410,
  );
  assert.equal(sends, 1);
});
