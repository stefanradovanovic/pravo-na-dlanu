import { votingDay } from "../src/lib/assembly-voting-week.ts";
import { dailyLimits, validLimits } from "../convex/ratingContract.ts";
import { DurableObject } from "cloudflare:workers";
import { createRemoteJWKSet, jwtVerify } from "jose";
import html from "./dashboard.html";
import tokens from "../src/app/design-tokens.css";
import components from "../src/app/components.css";
import controls from "./controls.generated.mjs";
import { update, summarize } from "./stats.mjs";
import {
  defaultSchedule,
  validSchedule,
  votingWindowId,
} from "../src/lib/live-voting.ts";
import {
  defaultSiteLimit,
  newerSiteUsage,
  siteUsageAt,
  validSiteLimit,
  validSiteUsage,
} from "../src/lib/site-voting-usage.ts";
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
  if (pathname === "/api/assembly-time" && request.method === "POST") {
    if (
      !env.ASSEMBLY_CONTROL_KEY ||
      request.headers.get("Authorization") !==
        "Bearer " + env.ASSEMBLY_CONTROL_KEY
    )
      return deny();
    const data = await request.json().catch(() => null);
    if (
      validSiteUsage(data?.siteUsage) &&
      data.siteUsage.confirmedAt <= Date.now() + 60000
    ) {
      await env.ROOM.getByName("site").confirmSiteUsage(data.siteUsage);
      return new Response(null, { status: 204 });
    }
    if (data?.fullUntil !== votingDay(Date.now()).endsAt)
      return new Response(null, { status: 400 });
    await env.ROOM.getByName("site").closeForDay(data.fullUntil);
    return new Response(null, { status: 204 });
  }
  if (request.method !== "GET") return deny();
  if (pathname === "/api/assembly-time")
    return env.ROOM.getByName("site").fetch(request);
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
  closeForDay(fullUntil) {
    // Older scheduled notifications do not carry a cap revision.
    const { windowId, siteLimitRevision } = this.settings().schedule;
    if (windowId > 0 || siteLimitRevision > 0) return;
    this.ctx.storage.kv.put("fullUntil", fullUntil);
    this.broadcast();
  }
  cacheSiteUsage(snapshot) {
    if (newerSiteUsage(snapshot, this.ctx.storage.kv.get("siteUsage")))
      this.ctx.storage.kv.put("siteUsage", snapshot);
  }
  confirmSiteUsage(snapshot) {
    const before = this.settings().schedule;
    this.cacheSiteUsage(snapshot);
    const after = this.settings().schedule;
    if (
      before.fullUntil !== after.fullUntil ||
      before.siteLimitRevision !== after.siteLimitRevision
    )
      this.broadcast();
  }
  async checkUsage() {
    // Retire undated schedules and cancel any recurring publication job.
    if (
      this.env.ASSEMBLY_CONTROL_KEY &&
      !validSchedule(this.ctx.storage.kv.get("settings")?.schedule) &&
      !this.ctx.storage.kv.get("pending")
    ) {
      const initial = this.settings();
      this.ctx.storage.kv.put("pending", {
        ...initial,
        revision: initial.revision + 1,
        schedule: { ...defaultSchedule, revision: initial.revision + 1 },
      });
    }
    if (this.ctx.storage.kv.get("pending"))
      await this.syncSchedule().catch(() =>
        console.error("Voting schedule synchronization pending"),
      );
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
  settings(now = Date.now()) {
    const saved = this.ctx.storage.kv.get("settings");
    const cached = this.ctx.storage.kv.get("siteUsage");
    const schedule = validSchedule(saved?.schedule)
      ? saved.schedule
      : { ...defaultSchedule, revision: 0 };
    const windowId = schedule.windowId ?? 0;
    const confirmation =
      cached?.windowId === windowId && cached.windowOn === schedule.on
        ? cached
        : undefined;
    const siteUsage = siteUsageAt(confirmation, now, windowId, schedule.on);
    const legacyFullUntil = this.ctx.storage.kv.get("fullUntil");
    const fullUntil =
      siteUsage?.remaining === 0
        ? votingDay(now).endsAt
        : !windowId && !confirmation?.revision && legacyFullUntil > now
          ? legacyFullUntil
          : undefined;
    return {
      notice: saved?.notice ?? "",
      limits: saved?.limits ?? dailyLimits,
      publishedAt: this.ctx.storage.kv.get("publishedAt") ?? null,
      revision: saved?.revision ?? 0,
      siteUsage,
      schedule: {
        ...schedule,
        windowId,
        fullUntil,
        siteLimitRevision: confirmation?.revision,
      },
    };
  }
  publicState() {
    const { notice, schedule, limits, publishedAt } = this.settings();
    return {
      notice,
      schedule: { ...schedule, limits, publishedAt },
      now: Date.now(),
      pending: !!this.ctx.storage.kv.get("pending"),
    };
  }
  broadcast() {
    const message = JSON.stringify(this.publicState());
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(message);
      } catch {
        /* Closing tab. */
      }
    }
  }
  async control(body, timeout = 8000) {
    if (!this.env.ASSEMBLY_CONTROL_KEY)
      throw Error("Voting control unavailable");
    const r = await fetch(this.env.VOTING_ORIGIN + "/assembly-control", {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(timeout),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + this.env.ASSEMBLY_CONTROL_KEY,
      },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw Error("Voting control unavailable");
    return r.json();
  }
  async syncSchedule() {
    const pending = this.ctx.storage.kv.get("pending");
    if (!pending) return;
    let schedule = pending.schedule;
    let siteUsage;
    let applied = true;
    if (this.env.LOCAL_PREVIEW === "1") {
      const now = Date.now();
      const current = this.settings(now).schedule;
      const windowId =
        pending.operation === "site-limit" || pending.operation === "limits"
          ? current.windowId
          : votingWindowId(current, schedule, now, pending.revision);
      schedule = { ...schedule, windowId };
      const old = this.ctx.storage.kv.get("siteUsage");
      const usage = siteUsageAt(old, now, windowId, schedule.on);
      siteUsage = {
        windowId,
        windowOn: schedule.on,
        revision: usage ? old.revision : 0,
        limit: usage?.limit ?? defaultSiteLimit,
        vote: usage?.vote ?? 0,
        warning: usage?.warning ?? 0,
        confirmedAt: now,
      };
      if (pending.operation === "site-limit") {
        applied =
          pending.windowId === current.windowId &&
          current.on === votingDay(now).startsAt;
        if (applied) {
          siteUsage.revision = pending.revision;
          siteUsage.limit = pending.limit;
        }
      }
    } else {
      if (pending.operation === "limits") {
        const ack = await this.control({
          operation: "limits",
          ...pending.limits,
          revision: pending.revision,
        });
        if (ack.revision !== pending.revision)
          throw Error("Invalid acknowledgement");
        siteUsage = ack.siteUsage;
      } else if (pending.operation === "site-limit") {
        const ack = await this.control({
          operation: "site-limit",
          limit: pending.limit,
          windowId: pending.windowId,
          revision: pending.revision,
        });
        if (
          ack.revision !== pending.revision ||
          typeof ack.applied !== "boolean" ||
          !validSiteUsage(ack.siteUsage) ||
          (ack.applied &&
            (ack.siteUsage.revision !== pending.revision ||
              ack.siteUsage.windowId !== pending.windowId))
        )
          throw Error("Invalid acknowledgement");
        siteUsage = ack.siteUsage;
        applied = ack.applied;
      } else {
        const ack = await this.control({ ...schedule, operation: "schedule" });
        ({ siteUsage, ...schedule } = ack);
        if (!validSchedule(schedule) || schedule.revision !== pending.revision)
          throw Error("Invalid acknowledgement");
      }
    }
    if (this.ctx.storage.kv.get("pending")?.revision !== pending.revision)
      return applied;
    if (validSiteUsage(siteUsage)) this.cacheSiteUsage(siteUsage);
    const { revision, notice, limits } = pending;
    this.ctx.storage.kv.put("settings", { revision, notice, limits, schedule });
    this.ctx.storage.kv.delete("pending");
    this.broadcast();
    return applied;
  }
  async fetch(request) {
    const settings = this.settings();
    if (new URL(request.url).pathname === "/api/assembly-time") {
      return Response.json(this.publicState(), {
        headers: {
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }
    if (request.method === "POST") {
      const data = await request.json().catch(() => null);
      if (data?.operation === "publish") {
        if (
          this.publishing ||
          data.revision !== settings.revision ||
          this.ctx.storage.kv.get("pending")
        )
          return new Response(null, { status: 409 });
        this.publishing = true;
        try {
          const { publishedAt } =
            this.env.LOCAL_PREVIEW === "1"
              ? { publishedAt: Date.now() }
              : await this.control({ operation: "publish" }, 30000);
          if (!Number.isSafeInteger(publishedAt))
            throw Error("Missing publication time");
          this.ctx.storage.kv.put("publishedAt", publishedAt);
          this.broadcast();
          return Response.json(
            { ...this.settings(), now: Date.now() },
            {
              headers: { "Cache-Control": "no-store" },
            },
          );
        } catch {
          return new Response(null, { status: 502 });
        } finally {
          this.publishing = false;
        }
      }
      if (
        typeof data?.notice !== "string" ||
        data.notice.length > 120 ||
        /[\x00-\x1f]/.test(data.notice)
      )
        return new Response(null, { status: 400 });
      const current = this.settings();
      if (
        data.revision !== current.revision ||
        (this.env.LOCAL_PREVIEW !== "1" &&
          this.env.ASSEMBLY_CONTROL_KEY &&
          !validSchedule(this.ctx.storage.kv.get("settings")?.schedule)) ||
        this.ctx.storage.kv.get("pending")
      )
        return new Response(null, { status: 409 });
      if (!validSchedule(data.schedule))
        return new Response(null, { status: 400 });
      const revision = current.revision + 1;
      const { on, start, end, paused } = data.schedule;
      if (
        on !== current.schedule.on &&
        on !== 0 &&
        on !== votingDay(Date.now()).startsAt
      )
        return new Response(null, { status: 409 });
      const saved = {
        notice: data.notice.trim(),
        revision,
        limits: current.limits,
        schedule: current.schedule,
      };
      if (data.operation === "site-limit") {
        if (!validSiteLimit(data.limit))
          return new Response(null, { status: 400 });
        const day = votingDay(Date.now()).startsAt;
        if (
          current.schedule.on !== day ||
          current.schedule.windowId !== data.siteLimitWindow
        )
          return new Response(null, { status: 409 });
        this.ctx.storage.kv.put("pending", {
          ...saved,
          notice: current.notice,
          operation: "site-limit",
          windowId: current.schedule.windowId,
          limit: data.limit,
        });
        try {
          if (!(await this.syncSchedule()))
            return new Response(null, { status: 409 });
        } catch {
          return new Response(null, { status: 503 });
        }
      } else if (data.operation === "limits") {
        if (!validLimits(data.limits))
          return new Response(null, { status: 400 });
        const { vote, warning } = data.limits;
        this.ctx.storage.kv.put("pending", {
          ...saved,
          notice: current.notice,
          operation: "limits",
          limits: { vote, warning },
        });
        try {
          await this.syncSchedule();
        } catch {
          return new Response(null, { status: 503 });
        }
      } else if (
        on !== current.schedule.on ||
        start !== current.schedule.start ||
        end !== current.schedule.end ||
        paused !== current.schedule.paused
      ) {
        this.ctx.storage.kv.put("pending", {
          ...saved,
          schedule: { on, start, end, paused, revision },
        });
        try {
          await this.syncSchedule();
        } catch {
          return new Response(null, { status: 503 });
        }
      } else {
        this.ctx.storage.kv.put("settings", saved);
        this.broadcast();
      }
      return Response.json(
        { ...this.settings(), now: Date.now() },
        {
          headers: { "Cache-Control": "no-store" },
        },
      );
    }
    if (new URL(request.url).pathname === "/live-presence") {
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify(this.publicState()));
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
        settings: {
          ...settings,
          pending: !!this.ctx.storage.kv.get("pending"),
          now,
        },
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
