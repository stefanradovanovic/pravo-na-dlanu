import { buildPushPayload } from "@block65/webcrypto-web-push";

const origin = "https://pravonadlanu.com";
export async function notifications(request, env) {
  if (request.headers.get("Origin") !== origin)
    return new Response(null, { status: 403 });
  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Cache-Control": "no-store",
  };
  const room = env.NEWS_LIVE.getByName("vesti");
  if (request.method === "GET")
    return new Response(await room.publicKey(), { headers });
  if (
    request.method !== "POST" ||
    !request.headers.get("Content-Type")?.startsWith("text/plain")
  )
    return new Response(null, { status: 400, headers });
  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > 4096)
    return new Response(null, { status: 413, headers });
  const data = await request.json().catch(() => null);
  if (
    !validSubscription(data?.subscription) ||
    !Array.isArray(data.topics) ||
    data.topics.length > 5
  )
    return new Response(null, { status: 400, headers });
  const ok = await room.subscribe(data.subscription, data.topics);
  return new Response(null, { status: ok ? 204 : 400, headers });
}

export function validSubscription(sub) {
  if (
    typeof sub?.endpoint !== "string" ||
    sub.endpoint.length > 2048 ||
    !/^B[\w-]{86}$/.test(sub.keys?.p256dh) ||
    !/^[\w-]{22}$/.test(sub.keys?.auth)
  )
    return false;
  try {
    const url = new URL(sub.endpoint);
    return (
      !url.username &&
      !url.password &&
      !url.port &&
      url.protocol === "https:" &&
      [
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "web.push.apple.com",
      ].includes(url.hostname) &&
      url.pathname.length > 1
    );
  } catch {
    return false;
  }
}

export async function generateKeys() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const raw = await crypto.subtle.exportKey("raw", pair.publicKey);
  return {
    subject: origin,
    privateKey: (await crypto.subtle.exportKey("jwk", pair.privateKey)).d,
    publicKey: btoa(String.fromCharCode(...new Uint8Array(raw)))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, ""),
  };
}

export async function deliver(
  vapid,
  { subscription, topics },
  items,
  send = fetch,
) {
  const matches = items.filter((item) =>
    item.topics.some((topic) => topics.includes(topic)),
  );
  if (!matches.length) return;
  const { headline, id } = matches[0];
  const payload = await buildPushPayload(
    {
      data: { headline: headline.slice(0, 300), id, count: matches.length },
      options: { ttl: 3600 },
    },
    subscription,
    vapid,
  );
  const response = await send(subscription.endpoint, {
    ...payload,
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  await response.body?.cancel();
  return response.status;
}
