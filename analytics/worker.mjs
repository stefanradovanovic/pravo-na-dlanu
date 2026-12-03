import { DurableObject } from "cloudflare:workers";
import { createRemoteJWKSet, jwtVerify } from "jose";
import html from "./dashboard.html";
import tokens from "../src/app/design-tokens.css";
import components from "../src/app/components.css";
import controls from "./controls.generated.mjs";
import { update, summarize } from "./stats.mjs";
import { validHours } from "./hours.mjs";
import { cloudflare, reconcile, cutoff } from "./guard.mjs";

const base = "/admin/analitika";
let keys;
async function allowed(request, env) {
  if (!env.ACCESS_TEAM || !env.ACCESS_AUD || !env.OWNER_EMAIL) return false;
  const issuer = "https://" + env.ACCESS_TEAM + ".cloudflareaccess.com";
  try {
    keys ??= createRemoteJWKSet(new URL(issuer + "/cdn-cgi/access/certs"));
    const { payload } = await jwtVerify(
      request.headers.get("Cf-Access-Jwt-Assertion"),
      keys,
      {
        issuer,
        audience: env.ACCESS_AUD,
        algorithms: ["RS256"],
        requiredClaims: ["exp"],
      },
    );
    return payload.email === env.OWNER_EMAIL;
  } catch {
    return false;
  }
}
export async function route(request, env, authorize = allowed) {
  const { pathname, origin } = new URL(request.url);
  const deny = () =>
    new Response(null, {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  if (pathname === base + "/settings" && request.method === "POST") {
    if (
      request.headers.get("Origin") !== origin ||
      request.headers.get("Content-Type") !== "application/json" ||
      !(await authorize(request, env))
    )
      return deny();
    return env.ROOM.getByName("site").fetch(request);
  }
  if (request.method !== "GET") return deny();
  if (pathname === "/live-presence") {
    if (
      request.headers.get("Origin") !== origin ||
      request.headers.get("Upgrade")?.toLowerCase() !== "websocket"
    )
      return deny();
    return env.ROOM.getByName("site").fetch(request);
  }
  if (
    ![base, base + "/", base + "/data", base + "/controls.js"].includes(
      pathname,
    ) ||
    !(await authorize(request, env))
  )
    return deny();
  if (pathname === base + "/data")
    return env.ROOM.getByName("site").fetch(request);
  if (pathname === base + "/controls.js")
    return new Response(controls, {
      headers: {
        "Content-Type": "text/javascript",
        "Cache-Control": "private, no-store",
      },
    });
  return new Response(
    html.replace("/* tokens */", () => tokens + components),
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy":
          "default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        "Set-Cookie":
          "pnd_ignore=1; Path=/; Max-Age=31536000; SameSite=Strict; Secure",
      },
    },
  );
}
const worker = {
  async scheduled(_event, env) {
    const result = await env.ROOM.getByName("site").checkUsage();
    if (result.error) throw Error("Usage guard: " + result.error);
    console.log("Usage guard", result.day, result.requests, result.paused);
  },
  fetch(request, env) {
    return route(request, env);
  },
};

export class Presence extends DurableObject {
  async checkUsage() {
    if (!this.env.USAGE_GUARD_TOKEN) {
      const state = { ...this.ctx.storage.kv.get("guard"), error: "missing" };
      this.ctx.storage.kv.put("guard", state);
      return state;
    }
    return reconcile(cloudflare(this.env), this.ctx.storage.kv, Date.now());
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS recent (at INTEGER, visitor TEXT, minutes TEXT)",
    );
  }
  async fetch(request) {
    const settings = this.ctx.storage.kv.get("settings") ?? {
      notice: "",
      revision: 0,
    };
    if (request.method === "POST") {
      const data = await request.json().catch(() => null);
      if (
        typeof data?.notice !== "string" ||
        data.notice.length > 120 ||
        /[\x00-\x1f]/.test(data.notice)
      )
        return new Response(null, { status: 400 });
      const current = this.ctx.storage.kv.get("settings") ?? settings;
      if (data.revision !== current.revision)
        return new Response(null, { status: 409 });
      if (data.hours != null && !validHours(data.hours))
        return new Response(null, { status: 400 });
      const saved = {
        notice: data.notice.trim(),
        hours: data.hours
          ? { open: data.hours.open, close: data.hours.close }
          : null,
        revision: current.revision + 1,
      };
      this.ctx.storage.kv.put("settings", saved);
      if (saved.notice !== current.notice)
        for (const socket of this.ctx.getWebSockets()) {
          try {
            socket.send(JSON.stringify({ notice: saved.notice }));
          } catch {
            /* Closing tab. */
          }
        }
      return Response.json(saved, { headers: { "Cache-Control": "no-store" } });
    }
    if (new URL(request.url).pathname === "/live-presence") {
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify({ notice: settings.notice }));
      return new Response(null, { status: 101, webSocket: client });
    }
    const now = Date.now();
    const open = this.ctx
      .getWebSockets()
      .map((s) => s.deserializeAttachment())
      .filter(Boolean);
    const closed = this.sql
      .exec("SELECT * FROM recent WHERE at > ?", now - 1800000)
      .toArray()
      .map((r) => ({
        id: r.visitor,
        at: r.at,
        minutes: JSON.parse(r.minutes),
      }));
    return Response.json(
      {
        ...summarize(open, closed, now),
        settings,
        guard: this.ctx.storage.kv.get("guard"),
        cutoff,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex",
        },
      },
    );
  }
  webSocketMessage(ws, message) {
    const v = update(ws.deserializeAttachment(), message, Date.now());
    if (!v) return ws.close(1008, "Invalid update");
    ws.serializeAttachment(v);
  }
  async webSocketClose(ws) {
    const v = ws.deserializeAttachment();
    if (!v || Date.now() - v.at >= 1800000) return;
    ws.serializeAttachment(null);
    this.sql.exec(
      "INSERT INTO recent VALUES (?,?,?)",
      v.at,
      v.id,
      JSON.stringify(v.minutes),
    );
    if ((await this.ctx.storage.getAlarm()) === null)
      await this.ctx.storage.setAlarm(Date.now() + 300000);
  }
  webSocketError(ws) {
    return this.webSocketClose(ws);
  }
  async alarm() {
    this.sql.exec("DELETE FROM recent WHERE at <= ?", Date.now() - 1800000);
    if (this.sql.exec("SELECT 1 FROM recent LIMIT 1").toArray().length)
      await this.ctx.storage.setAlarm(Date.now() + 300000);
  }
}
export default worker;
