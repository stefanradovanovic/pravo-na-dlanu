import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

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
    (await connect("https://3d.pravonadlanu.com", "/admin/analitika/live"))
      .status,
    403,
  );
  assert.equal(forwarded, 1);
});
