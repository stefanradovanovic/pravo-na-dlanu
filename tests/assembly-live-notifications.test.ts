import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import directory from "../content/assembly-directory.json";
import { deputyMessageOrigin, deputyMessagePath, type DeputyMessage } from "../src/lib/deputy-messages";

const bundle = await build({
  entryPoints: ["analytics/worker.mjs"],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  loader: { ".html": "text", ".css": "text" },
  plugins: [
    {
      name: "worker-test-runtime",
      setup(api) {
        api.onResolve(
          { filter: /^(cloudflare:workers|jose)$|controls\.generated\.mjs$/ },
          ({ path }) => ({ path, namespace: "fixture" }),
        );
        api.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents:
            path === "cloudflare:workers"
              ? "export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"
              : path === "jose"
                ? "export const createRemoteJWKSet = () => {}; export const jwtVerify = () => { throw Error('No Access identity'); };"
                : "export default '';",
        }));
      },
    },
  ],
});
const { route, Presence, AssemblyChat } = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

test("only the new admin paths serve the private dashboard after authorization", async () => {
  const origin = "https://pravonadlanu.com";
  const allow = () => Date.now() + 3600000;
  const env = { CHAT: { getByName: () => ({ grant: async () => {} }) } };
  for (const path of ["/admin", "/admin/"]) {
    const request = new Request(origin + path);
    assert.equal((await route(request, {})).status, 403);
    const response = await route(request, env, allow);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.match(await response.text(), /admin\/controls\.js/);
  }
  for (const path of ["/admin/data", "/admin/controls.js", "/admin/news-topics"]) {
    assert.equal((await route(new Request(origin + path), {})).status, 403);
  }
  for (const path of ["/admin/analitika", "/admin/analitika/", "/admin/analitika/data"]) {
    assert.equal((await route(new Request(origin + path), env, allow)).status, 403);
  }
});

test("deputy messages enforce both daily quotas and keep live history separate from previews", async (t) => {
  let now = Date.parse("2026-12-10T22:59:59.999Z");
  t.mock.method(Date, "now", () => now);
  const values = new Map<string, unknown>();
  const env = { LOCAL_PREVIEW: "1" };
  const context = {
    storage: {
      kv: {
        get: (key: string) => values.get(key),
        put: (key: string, value: unknown) => values.set(key, value),
        list: ({ prefix, reverse }: { prefix: string; reverse?: boolean }) => {
          const rows = [...values].filter(([key]) => key.startsWith(prefix))
            .sort(([a], [b]) => a < b ? -1 : 1);
          return reverse ? rows.reverse() : rows;
        },
      },
      transactionSync: <T>(operation: () => T) => operation(),
    },
  };
  const room = new Presence(context, env);
  const liveRoom = new Presence(context, {});
  const local = { ...env, ROOM: { getByName: () => room } };
  const live = { ROOM: { getByName: () => liveRoom } };
  const credential = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const deputies = directory.members.slice(0, 11).map(({ id }) => id);
  values.set(
    `deputy-message-preview:history:older-browser:${deputies[0]}:${now - 86_400_000}`,
    {
      id: "older-message",
      text: "Ранија пробна порука.",
      sentAt: now - 86_400_000,
    },
  );
  const submit = (
    memberId: string | undefined,
    options: {
      credential?: string;
      requestId?: string;
      ip?: string | null;
      message?: string;
      nickname?: string;
      mode?: "live" | "blocked-preview";
      origin?: string;
      operation?: "allowance" | "history";
    } = {},
  ) => {
    const isLive = options.mode === "live";
    const endpoint = isLive ? deputyMessageOrigin : "http://127.0.0.1:8787";
    const origin = isLive ? "https://3d.pravonadlanu.com" : "http://127.0.0.1:3000";
    return route(
      new Request(endpoint + deputyMessagePath, {
        method: "POST",
        headers: {
          Origin: options.origin ?? origin,
          "Content-Type": "application/json",
          ...(options.ip === null
            ? {}
            : { "CF-Connecting-IP": options.ip ?? "192.0.2.1" }),
        },
        body: JSON.stringify({
          operation: options.operation,
          term: directory.term,
          memberId,
          message: options.message ?? "Пробна порука.",
          nickname: options.nickname,
          credential: options.credential ?? credential,
          requestId: options.requestId ?? crypto.randomUUID(),
        }),
      }),
      options.mode ? live : local,
    );
  };
  const result = async (response: Promise<Response>) => (await response).json();
  const status = async (response: Promise<Response>) =>
    (await result(response)).status;
  const allowance = (memberId?: string) =>
    result(submit(memberId, { operation: "allowance" }));

  assert.equal(
    (await submit(deputies[0], { mode: "blocked-preview" })).status,
    404,
  );
  assert.equal((await submit(deputies[0], { message: "   " })).status, 400);
  assert.equal((await submit("invalid-deputy")).status, 400);
  assert.deepEqual(await allowance(), {
    status: "allowance",
    remaining: 10,
    resetsAt: now + 1,
  });
  const beforeSending = await allowance(deputies[0]);
  assert.equal(beforeSending.total, 1);
  assert.equal(beforeSending.contactedToday, false);
  assert.equal((await allowance(deputies[1])).total, 0);
  const accepted = await result(
    submit(deputies[0], { requestId, nickname: " Мина " }),
  );
  assert.equal(accepted.status, "accepted");
  assert.equal(accepted.contactedToday, true);
  assert.equal(await status(submit(deputies[0], { requestId })), "accepted");
  assert.equal((await allowance()).remaining, 9);
  const afterSending = await allowance(deputies[0]);
  assert.equal(afterSending.total, 2);
  assert.equal(afterSending.contactedToday, true);
  assert.equal((await allowance(deputies[1])).contactedToday, false);
  const thread = (await result(submit(deputies[0], { operation: "history" }))).messages;
  assert.equal(thread[0].text, "Ранија пробна порука.");
  assert.deepEqual(thread[1], accepted.message);
  assert.equal(thread.length, 2);
  assert.deepEqual(
    (await result(submit(deputies[1], { operation: "history" }))).messages,
    [],
  );
  assert.deepEqual(
    (
      await result(
        submit(deputies[0], {
          operation: "history",
          credential: crypto.randomUUID(),
        }),
      )
    ).messages,
    thread,
  );
  assert.equal(
    await status(submit(deputies[0], { ip: "192.0.2.2" })),
    "already-contacted",
  );
  assert.equal(
    await status(submit(deputies[0], { credential: crypto.randomUUID() })),
    "already-contacted",
  );
  assert.equal(
    await status(
      submit(deputies[0], { credential: crypto.randomUUID(), ip: "192.0.2.3" }),
    ),
    "accepted",
  );
  assert.equal((await allowance(deputies[0])).total, 3);
  const results = await Promise.all(
    deputies.slice(1).map((id) => status(submit(id))),
  );
  assert.equal(results.filter((result) => result === "accepted").length, 9);
  assert.equal(results.filter((result) => result === "daily-limit").length, 1);
  assert.equal((await allowance()).remaining, 0);
  const unused = deputies[1 + results.indexOf("daily-limit")];
  assert.equal(
    await status(submit(unused, { ip: "192.0.2.2" })),
    "daily-limit",
  );
  assert.equal(
    await status(submit(unused, { credential: crypto.randomUUID() })),
    "daily-limit",
  );
  assert.equal(
    await status(
      submit(unused, { credential: crypto.randomUUID(), ip: "192.0.2.2" }),
    ),
    "accepted",
  );
  assert.equal(await status(submit(deputies[0], { requestId })), "accepted");

  now += 1;
  values.set("deputyMessagesEnabled", false);
  assert.equal(await status(submit(deputies[0], { operation: "history" })), "unavailable");
  assert.equal(await status(submit(deputies[0])), "unavailable");
  assert.deepEqual(await allowance(), { status: "unavailable" });
  values.set("deputyMessagesEnabled", true);
  assert.equal((await allowance()).remaining, 10);
  const afterMidnight = await allowance(deputies[0]);
  assert.equal(afterMidnight.total, 3);
  assert.equal(afterMidnight.contactedToday, false);
  assert.equal(await status(submit(deputies[0])), "accepted");
  assert.equal(await status(submit(deputies[0])), "already-contacted");
  const history = await result(submit(deputies[0], { operation: "history" }));
  assert.equal(history.total, 4);
  assert.equal(history.contactedToday, true);
  assert.deepEqual(
    history.messages.map(({ sentAt }: { sentAt: number }) => sentAt),
    [now - 86_400_001, now - 1, now - 1, now],
  );
  assert.equal(history.messages.at(-1).nickname, "Гост");

  const livePost = { mode: "live" as const };
  const liveHistory = { ...livePost, operation: "history" as const };
  const deputy = deputies[0];
  assert.equal(
    (await submit(deputy, { ...livePost, origin: "https://other.example" })).status,
    404,
  );
  assert.equal((await submit(deputy, { ...livePost, ip: null })).status, 403);
  const liveEndpoint = deputyMessageOrigin + deputyMessagePath;
  const preflight = await route(
    new Request(liveEndpoint, {
      method: "OPTIONS",
      headers: { Origin: "https://3d.pravonadlanu.com" },
    }),
    live,
  );
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("Access-Control-Allow-Origin"),
    "https://3d.pravonadlanu.com",
  );
  const oversized = await route(
    new Request(liveEndpoint, {
      method: "POST",
      headers: {
        Origin: deputyMessageOrigin,
        "Content-Type": "application/json",
        "CF-Connecting-IP": "192.0.2.1",
      },
      body: JSON.stringify({ ignored: "љ".repeat(20_000) }),
    }),
    live,
  );
  assert.equal(oversized.status, 413);
  assert.deepEqual((await result(submit(deputy, liveHistory))).messages, []);

  const liveRequest = { ...livePost, requestId, message: "Сачувана порука." };
  const save = await submit(deputy, liveRequest);
  assert.equal(save.headers.get("Cache-Control"), "no-store");
  const saved = await save.json();
  assert.equal(saved.status, "accepted");
  assert.equal(saved.remaining, 9);
  assert.equal(saved.total, 1);
  assert.equal(saved.message.text, liveRequest.message);
  assert.equal(await status(submit(deputy, livePost)), "already-contacted");
  const liveAttempts = await Promise.all(
    deputies.slice(1).map((id) => status(submit(id, livePost))),
  );
  assert.equal(liveAttempts.filter((value) => value === "accepted").length, 9);
  assert.equal(liveAttempts.filter((value) => value === "daily-limit").length, 1);
  const otherBrowser = await result(
    submit(deputy, { ...liveHistory, credential: crypto.randomUUID() }),
  );
  assert.deepEqual(otherBrowser.messages, [saved.message]);
  assert.equal(otherBrowser.total, 1);
  assert.equal(otherBrowser.contactedToday, true);

  now += 86_400_000;
  const replay = await result(submit(deputy, liveRequest));
  assert.equal(replay.status, "accepted");
  assert.equal(replay.remaining, 10);
  assert.equal(replay.total, 1);
  assert.equal(replay.contactedToday, false);
  assert.equal(await status(submit(deputy, livePost)), "accepted");
  assert.equal((await result(submit(deputy, liveHistory))).messages.length, 2);
});

test("the owner inbox pages all messages and per-deputy messages, including existing rows", async (t) => {
  t.mock.method(Date, "now", () => 1796943601000);
  const deputy = directory.members[0].id;
  const otherDeputy = directory.members[1].id;
  const rows = new Map<string, unknown>([["deputyMessagesEnabled", false]]);
  for (let index = 0; index < 102; index++) {
    const browser = String(index).padStart(64, "0");
    const message = {
      id: crypto.randomUUID(),
      text: `Порука ${index}`,
      sentAt: 1796943600000 + index,
    };
    rows.set(`deputy-message:history:${browser}:${deputy}:${message.id}`, message);
  }
  rows.set(`deputy-message-preview:history:fixture:${otherDeputy}:1`, {
    id: "preview",
    text: "Пробна порука",
    sentAt: 1,
  });
  const requestedLimits: number[] = [];
  const room = new Presence(
    {
      storage: {
        transactionSync: <T>(operation: () => T) => operation(),
        kv: {
          get: (key: string) => rows.get(key),
          put: (key: string, value: unknown) => rows.set(key, value),
          list: ({ prefix, startAfter, end, reverse, limit }: {
            prefix: string; startAfter?: string; end?: string; reverse?: boolean; limit: number;
          }) => {
            requestedLimits.push(limit);
            const result = [...rows]
              .filter(([key]) => key.startsWith(prefix) && (!startAfter || key > startAfter) && (!end || key < end))
              .sort(([a], [b]) => (a < b ? -1 : 1));
            return (reverse ? result.reverse() : result).slice(0, limit);
          },
        },
      },
    },
    {},
  );
  const env = { ROOM: { getByName: () => room } };
  const url = "https://pravonadlanu.com/admin/deputy-messages";
  const load = (memberId?: string, before?: string) => {
    const params = new URLSearchParams();
    if (memberId !== undefined) params.set("deputy", memberId);
    if (before) params.set("before", before);
    return route(new Request(`${url}?${params}`), env, () => Date.now() + 60_000);
  };

  const denied = await route(new Request(`${url}?deputy=${deputy}`), env, () => false);
  assert.equal(denied.status, 403);
  assert.deepEqual(requestedLimits, []);
  assert.equal((await load("unknown")).status, 400);
  assert.equal((await load(deputy, "invalid")).status, 400);
  assert.equal((await (await load(deputy)).json()).indexing, true);
  const first = await load(deputy);
  assert.equal(first.headers.get("Cache-Control"), "private, no-store");
  const page = await first.json();
  assert.equal(page.indexing, false);
  assert.equal(page.messages.length, 25);
  assert.equal(page.messages[0].text, "Порука 101");
  const older = await (await load(deputy, page.next)).json();
  assert.equal(older.messages[0].text, "Порука 76");
  assert.equal(older.messages.length, 25);
  assert.deepEqual((await (await load(otherDeputy)).json()).messages, []);
  assert.deepEqual(requestedLimits, [101, 26, 101, 26, 26, 26]);

  const historical = {
    id: crypto.randomUUID(),
    text: "Ранија порука другом посланику",
    sentAt: 1796943600101,
  };
  const historyKey = ["deputy-message", "history", "0".repeat(64), otherDeputy, historical.id].join(":");
  rows.set(historyKey, historical);
  assert.equal((await route(new Request(url), env, () => false)).status, 403);
  assert.equal((await load(undefined, "invalid")).status, 400);
  assert.equal((await (await load()).json()).indexing, true);
  const all = await (await load()).json();
  assert.equal(all.indexing, false);
  assert.equal(all.messages.length, 25);
  assert.equal(all.messages[0].text, "Порука 101");
  assert.equal(all.messages[0].memberId, deputy);
  assert.deepEqual(all.messages[1], { ...historical, memberId: otherDeputy });
  const next = await (await load(undefined, all.next)).json();
  assert.equal(next.messages[0].text, "Порука 77");
  assert.equal(next.messages.length, 25);
  const pagedIds = [...all.messages, ...next.messages].map(({ id }) => id);
  assert.equal(new Set(pagedIds).size, 50);
  assert.deepEqual(requestedLimits.slice(6), [101, 26, 101, 26, 26]);

  rows.set("deputyMessagesEnabled", true);
  const submission = {
    browser: "1".repeat(64),
    network: "2".repeat(64),
    memberId: otherDeputy,
    requestId: crypto.randomUUID(),
    message: "Нова порука другом посланику",
    nickname: "Мина",
    readAllowance: false,
  };
  assert.equal(room.recordDeputyMessage(submission).status, "accepted");
  assert.equal(room.recordDeputyMessage(submission).status, "accepted");
  const refreshed: { messages: (DeputyMessage & { memberId: string })[] } =
    await (await load()).json();
  assert.deepEqual(refreshed.messages[0], {
    id: submission.requestId,
    memberId: otherDeputy,
    nickname: submission.nickname,
    text: submission.message,
    sentAt: Date.now(),
  });
  assert.equal(refreshed.messages.filter(({ id }) => id === submission.requestId).length, 1);

  const readCard = (before?: string) =>
    route(new Request(deputyMessageOrigin + deputyMessagePath, {
      method: "POST",
      headers: {
        Origin: "https://3d.pravonadlanu.com",
        "Content-Type": "application/json",
        "CF-Connecting-IP": "192.0.2.4",
      },
      body: JSON.stringify({
        operation: "history", term: directory.term, memberId: deputy, before,
      }),
    }), env);
  assert.equal((await readCard(page.next)).status, 400);
  assert.equal((await (await readCard()).json()).indexing, true);
  const messages: DeputyMessage[] = [];
  let before: string | undefined;
  do {
    const batch = await (await readCard(before)).json();
    assert.equal(batch.status, "history");
    assert.equal(batch.contactedToday, undefined);
    assert.equal(batch.remaining, undefined);
    assert.ok(batch.messages.length <= 25);
    if (batch.next) assert.match(batch.next, /^\d{16}:[a-f0-9-]{36}$/);
    messages.unshift(...batch.messages);
    before = batch.next;
  } while (before);
  assert.deepEqual(messages.map(({ text }) => text),
    Array.from({ length: 102 }, (_, index) => `Порука ${index}`));
  assert.equal(new Set(messages.map(({ id }) => id)).size, 102);
  assert.deepEqual(Object.keys(messages[0]).sort(), ["id", "sentAt", "text"]);
  assert.notEqual(messages.at(-1)?.id, page.messages[0].id);
});

test("authenticated publication updates broadcast once and never move viewers backwards", async (t) => {
  const now = Date.parse("2026-12-10T17:10:00Z");
  t.mock.method(Date, "now", () => now);
  const values = new Map();
  const messages: { schedule: { publishedAt: number } }[] = [];
  const socket = {
    deserializeAttachment: () => ({}),
    send: (body: string) => messages.push(JSON.parse(body)),
  };
  const room = new Presence(
    {
      storage: {
        kv: {
          get: (key: string) => values.get(key),
          put: (key: string, value: unknown) => values.set(key, value),
        },
      },
      getWebSockets: () => [socket],
    },
    {},
  );
  const env = {
    ASSEMBLY_CONTROL_KEY: "fixture",
    ROOM: { getByName: () => room },
  };
  const notify = (publishedAt: number, token = "fixture") =>
    route(
      new Request("https://pravonadlanu.com/api/assembly-time", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ publishedAt }),
      }),
      env,
    );
  assert.equal((await notify(now, "wrong")).status, 403);
  assert.equal((await notify(now - 300001)).status, 400);
  assert.equal((await notify(now + 60001)).status, 400);
  assert.equal(messages.length, 0);
  assert.equal((await notify(now)).status, 204);
  assert.equal(messages[0].schedule.publishedAt, now);
  assert.equal((await notify(now)).status, 204);
  assert.equal((await notify(now - 1)).status, 204);
  assert.equal(messages.length, 1);
});

test("the dashboard saves and broadcasts deputy message visibility independently of voting", async () => {
  const values = new Map<string, unknown>();
  const messages: { deputyMessagesEnabled: boolean }[] = [];
  const room = new Presence(
    {
      storage: {
        kv: {
          get: (key: string) => values.get(key),
          put: (key: string, value: unknown) => values.set(key, value),
        },
      },
      getWebSockets: () => [
        {
          deserializeAttachment: () => ({}),
          send: (body: string) => messages.push(JSON.parse(body)),
        },
      ],
    },
    {},
  );
  const origin = "https://pravonadlanu.com";
  const env = { ROOM: { getByName: () => room } };
  const save = (
    enabled: boolean,
    previousEnabled: boolean,
    authorized = true,
  ) =>
    route(
      new Request(origin + "/admin/settings", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "deputy-messages",
          enabled,
          previousEnabled,
        }),
      }),
      env,
      async () => authorized,
    );
  const readTime = async () =>
    (await route(new Request(origin + "/api/assembly-time"), env)).json();
  const initial = await readTime();
  assert.equal(initial.deputyMessagesEnabled, true);
  assert.equal((await save(false, true, false)).status, 403);
  assert.equal((await save(false, false)).status, 409);
  assert.equal(messages.length, 0);
  const saved = await save(false, true);
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).deputyMessagesEnabled, false);
  assert.equal((await save(false, true)).status, 200);
  assert.deepEqual(
    messages.map((message) => message.deputyMessagesEnabled),
    [false],
  );
  const hidden = await readTime();
  assert.equal(hidden.deputyMessagesEnabled, false);
  assert.deepEqual(hidden.schedule, initial.schedule);
  assert.equal((await save(true, false)).status, 200);
  assert.equal((await readTime()).deputyMessagesEnabled, true);
  assert.deepEqual(
    messages.map((message) => message.deputyMessagesEnabled),
    [false, true],
  );
});

test("chat presence counts distinct visitors and excludes moderator identities", (t) => {
  const now = Date.parse("2026-12-10T17:10:00Z");
  t.mock.method(Date, "now", () => now);
  const connection = (guest: string, until = 0, readyState = 1) => {
    const counts: number[] = [];
    return {
      counts,
      readyState,
      deserializeAttachment: () => ({ guest, until }),
      send: (body: string) => counts.push(JSON.parse(body).count),
    };
  };
  const moderator = connection("admin", now + 60_000);
  const secondModerator = connection("second-admin", now + 60_000);
  const visitor = connection("visitor");
  const sockets = [moderator];
  const chat = Object.create(AssemblyChat.prototype);
  chat.ctx = { getWebSockets: () => sockets };
  chat.presence();
  assert.deepEqual(moderator.counts, [0]);

  sockets.push(
    connection("admin"),
    visitor,
    connection("visitor"),
    connection("another-visitor"),
    secondModerator,
    connection("expired-admin", now - 1),
    connection("disconnected-visitor", 0, 3),
  );
  chat.presence();
  assert.deepEqual(moderator.counts, [0, 2]);
  assert.deepEqual(secondModerator.counts, [2]);
  assert.deepEqual(visitor.counts, []);
});

test("the public live stream accepts the 3D origin and rejects unrelated origins", async () => {
  let forwarded = 0;
  const env = {
    ROOM: {
      getByName: () => ({
        fetch: () => {
          forwarded++;
          return new Response(null, { status: 204 });
        },
      }),
    },
  };
  const connect = (origin: string, path = "/api/assembly-live") =>
    route(
      new Request("https://pravonadlanu.com" + path, {
        headers: { Origin: origin, Upgrade: "websocket" },
      }),
      env,
      async () => false,
    );
  assert.equal((await connect("https://3d.pravonadlanu.com")).status, 204);
  assert.equal((await connect("https://unrelated.example")).status, 403);
  assert.equal(
    (await connect("https://3d.pravonadlanu.com", "/admin/live"))
      .status,
    403,
  );
  assert.equal(forwarded, 1);
});
