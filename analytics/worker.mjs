import { chatRoute, dashboardChatCookie } from "./chat.mjs";
export { AssemblyChat } from "./chat.mjs";
import { votingDay } from "../src/lib/assembly-voting-week.ts";
import { validWeekly, weeklyCalendar } from "./weekly.mjs";
import { parseWelcomeNotice } from "../src/lib/assembly-welcome-notice.ts";
import { ratingLimitsAt, validLimits } from "../convex/ratingContract.ts";
import {
  hallPollControlPath,
  pollRequestLimit,
} from "../convex/hallPollContract.ts";
import { DurableObject } from "cloudflare:workers";
import { createRemoteJWKSet, jwtVerify } from "jose";
import html from "./dashboard.html";
import tokens from "../src/app/design-tokens.css";
import components from "../src/app/components.css";
import dashboardStyles from "./dashboard.css";
import controls from "./controls.generated.mjs";
import { voterIdentityResponse } from "./assembly-voter.mjs";
import { deputyMessagePath } from "../src/lib/deputy-messages.ts";
import {
  deputyInboxQuery,
  deputyMessageRoute,
  listDeputyInbox,
  recordDeputyMessage,
} from "./deputy-messages.mjs";
import {
  defaultSchedule,
  extendedRefreshMinutes,
  extendsVotingSchedule,
  nextSlot,
  validRefreshMinutes,
  validSchedule,
  votingWindowId,
  windows,
} from "../src/lib/live-voting.ts";
import {
  defaultSiteLimit,
  newerSiteUsage,
  siteUsageAt,
  validSiteLimit,
  validSiteUsage,
} from "../src/lib/site-voting-usage.ts";

import { localClock, newsDay } from "../src/lib/news.ts";
import { topicSettings } from "../scripts/news-topics.ts";
import defaults from "../scripts/news-topics.json";
const base = "/admin";
const publicStream = "/api/assembly-live";
const presenceCookie = "pnd_dashboard_presence=off";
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
    return payload.email === env.OWNER_EMAIL ? payload.exp * 1000 : false;
  } catch {
    return false;
  }
}
export async function route(request, env, authorize = allowed) {
  const { pathname, origin, protocol, searchParams } = new URL(request.url);
  if (pathname === "/api/assembly-voter") return voterIdentityResponse(request);
  if (pathname === deputyMessagePath) return deputyMessageRoute(request, env);
  if (pathname === "/api/assembly-chat" || pathname === base + "/chat/status")
    return chatRoute(request, env, authorize);
  const deny = () =>
    new Response(null, {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  if (pathname === "/api/news-pins" && request.method === "GET") {
    return Response.json(await env.ROOM.getByName("site").newsPins(), {
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (pathname === base + "/news-pins") {
    if (!(await authorize(request, env))) return deny();
    if (request.method === "GET")
      return Response.json({editor:true}, {headers:{"Cache-Control":"private, no-store"}});
    if (request.method !== "POST" ||
        request.headers.get("Origin") !== origin ||
        request.headers.get("Content-Type") !== "application/json") return deny();
    if (Number(request.headers.get("Content-Length")) > 1024)
      return new Response(null, {status:413});
    const body = await request.json().catch(() => null);
    if (typeof body?.id !== "string" || !/^vest-\d{4}-\d{2}-\d{2}-[a-z0-9]{1,7}$/.test(body.id) ||
        typeof body.pinned !== "boolean" || typeof body.day !== "string")
      return new Response(null, {status:400});
    const saved = await env.ROOM.getByName("site").setNewsPin(body.day, body.id, body.pinned);
    return Response.json(saved, {status:saved ? 200 : 409});
  }
  if (pathname === base + "/news-topics") {
    if (!["GET", "POST"].includes(request.method) || !(await authorize(request, env))) return deny();
    const room = env.ROOM.getByName("site");
    const headers = { "Cache-Control": "private, no-store" };
    if (request.method === "GET") return Response.json(await room.newsTopics(), { headers });
    if (request.headers.get("Origin") !== origin ||
        request.headers.get("Content-Type") !== "application/json") return deny();
    if (Number(request.headers.get("Content-Length")) > 64000)
      return new Response(null, { status: 413, headers });
    const body = await request.json().catch(() => null);
    const parsed = topicSettings.safeParse(body?.rules);
    if (!parsed.success || !Number.isSafeInteger(body?.revision))
      return new Response(null, { status: 400, headers });
    const saved = await room.saveNewsTopics(body.revision, parsed.data);
    return Response.json(saved, { status: saved ? 200 : 409, headers });
  }
  if (pathname === base + "/hall-polls") {
    if (
      !["GET", "POST"].includes(request.method) ||
      !(await authorize(request, env)) ||
      (request.method === "POST" &&
        (request.headers.get("Origin") !== origin ||
          request.headers.get("Content-Type") !== "application/json"))
    )
      return deny();
    const headers = { "Cache-Control": "private, no-store" };
    if (!env.VOTING_ORIGIN || !env.ASSEMBLY_CONTROL_KEY)
      return new Response(null, { status: 503, headers });
    if (Number(request.headers.get("Content-Length")) > pollRequestLimit)
      return new Response(null, { status: 413, headers });
    const body =
      request.method === "GET"
        ? JSON.stringify({
            operation: "list",
            room: searchParams.get("room") ?? undefined,
          })
        : await request.text();
    if (new TextEncoder().encode(body).byteLength > pollRequestLimit)
      return new Response(null, { status: 413, headers });
    try {
      const response = await fetch(
        new URL(hallPollControlPath, env.VOTING_ORIGIN),
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.ASSEMBLY_CONTROL_KEY,
            "Content-Type": "application/json",
          },
          body,
          redirect: "manual",
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (response.status >= 300 && response.status < 400)
        return new Response(null, { status: 503, headers });
      return new Response(response.body, {
        status: response.status,
        headers: { ...headers, "Content-Type": "application/json" },
      });
    } catch (error) {
      console.error("Hall poll dashboard request failed", error);
      return new Response(null, { status: 503, headers });
    }
  }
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
    if (data?.publishedAt !== undefined) {
      if (
        !Number.isSafeInteger(data.publishedAt) ||
        data.publishedAt < Date.now() - 300000 ||
        data.publishedAt > Date.now() + 60000 ||
        (data.siteUsage !== undefined && !validSiteUsage(data.siteUsage))
      )
        return new Response(null, { status: 400 });
      const room = env.ROOM.getByName("site");
      if (data.siteUsage) await room.confirmSiteUsage(data.siteUsage);
      await room.confirmPublication(data.publishedAt);
      return new Response(null, { status: 204 });
    }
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
  const socketUpgrade =
    request.headers.get("Origin") === origin &&
    request.headers.get("Upgrade")?.toLowerCase() === "websocket";
  if (pathname === publicStream) {
    const publicUpgrade =
      request.headers.get("Upgrade")?.toLowerCase() === "websocket" &&
      [
        origin,
        "https://3d.pravonadlanu.com",
        "https://www.pravonadlanu.com",
      ].includes(request.headers.get("Origin"));
    if (!publicUpgrade) return deny();
    const uncounted = request.headers
      .get("Cookie")
      ?.split(/;\s*/)
      .includes(presenceCookie);
    const headers = new Headers(request.headers);
    headers.set("X-Count-Site-Viewer", uncounted ? "0" : "1");
    return env.ROOM.getByName("site").fetch(new Request(request, { headers }));
  }
  if (pathname === base + "/live") {
    if (!socketUpgrade) return deny();
    const expiresAt = await authorize(request, env);
    if (!expiresAt) return deny();
    const headers = new Headers(request.headers);
    headers.set("X-Visitor-Stream-Expires", String(expiresAt));
    return env.ROOM.getByName("site").fetch(new Request(request, { headers }));
  }
  if (
    ![
      base,
      base + "/",
      base + "/data",
      base + "/controls.js",
      base + "/deputy-messages",
    ].includes(pathname)
  )
    return deny();
  const expiresAt = await authorize(request, env);
  if (!expiresAt) return deny();
  if (pathname === base + "/data")
    return env.ROOM.getByName("site").fetch(request);
  if (pathname === base + "/deputy-messages") {
    const headers = { "Cache-Control": "private, no-store" };
    if (request.method !== "GET")
      return new Response(null, {
        status: 405,
        headers: { ...headers, Allow: "GET" },
      });
    const query = deputyInboxQuery(searchParams);
    if (!query) return new Response(null, { status: 400, headers });
    const inbox = await env.ROOM.getByName("site").listDeputyInbox(query);
    return Response.json(inbox, { headers });
  }
  if (pathname === base + "/controls.js")
    return new Response(controls, {
      headers: {
        "Content-Type": "text/javascript",
        "Cache-Control": "private, no-store",
      },
    });
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "Set-Cookie": `${presenceCookie}; Path=${publicStream}; Max-Age=${Math.floor((expiresAt - Date.now()) / 1000)}; HttpOnly; SameSite=Strict${protocol === "https:" ? "; Secure" : ""}`,
    "Content-Security-Policy": `default-src 'none'; connect-src 'self' ${origin.replace(/^http/, "ws")}; style-src 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
  });
  if (request.method === "GET") {
    try {
      const moderatorCookie = await dashboardChatCookie(
        env,
        expiresAt,
        protocol === "https:",
      );
      if (moderatorCookie) headers.append("Set-Cookie", moderatorCookie);
    } catch {
      console.error("Could not start the dashboard chat session.");
    }
  }
  return new Response(
    html.replace("/* styles */", () => tokens + components + dashboardStyles),
    { headers },
  );
}
const worker = {
  async scheduled(_event, env) {
    await env.ROOM.getByName("site").syncPendingSchedule();
  },
  fetch(request, env) {
    return route(request, env);
  },
};

export class Presence extends DurableObject {
  newsPins() {
    const day = newsDay(localClock(new Date()));
    const saved = this.ctx.storage.kv.get("newsPins");
    return saved?.day === day ? saved : { day, ids: [] };
  }

  setNewsPin(day, id, pinned) {
    const current = this.newsPins();
    if (day !== current.day) return null;
    const ids = current.ids.filter(key => key !== id);
    if (pinned) ids.unshift(id);
    const next = { day, ids };
    this.ctx.storage.kv.put("newsPins", next);
    return next;
  }

  newsTopics() {
    return this.ctx.storage.kv.get("newsTopics") ?? { revision: 0, rules: defaults };
  }

  saveNewsTopics(revision, rules) {
    if (revision !== this.newsTopics().revision) return null;
    const next = { revision: revision + 1, rules };
    this.ctx.storage.kv.put("newsTopics", next);
    return next;
  }

  listDeputyInbox(query) {
    return listDeputyInbox(this.ctx.storage, query, this.env.LOCAL_PREVIEW === "1");
  }

  recordDeputyMessage(submission) {
    return recordDeputyMessage(
      this.ctx.storage,
      Date.now(),
      submission,
      this.env.LOCAL_PREVIEW === "1",
    );
  }

  confirmPublication(publishedAt) {
    if (publishedAt <= (this.ctx.storage.kv.get("publishedAt") ?? 0)) return;
    this.ctx.storage.kv.put("publishedAt", publishedAt);
    this.broadcast();
  }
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
  async advanceCalendar() {
    const kv = this.ctx.storage.kv;
    const now = Date.now();
    const current = this.settings(now);
    if (kv.get("pending")) {
      await this.ctx.storage.setAlarm(now + 15000);
      return;
    }
    if (!current.queue.length && !current.weekly) return;
    const end =
      current.schedule.on &&
      windows(current.schedule, current.schedule.on).at(-1)?.end;
    if (end > now) {
      await this.ctx.storage.setAlarm(end);
      return;
    }
    const remaining = current.queue.filter(
      (item) => windows(item, item.on).at(-1)?.end > now,
    );
    const { calendar, weekly } = weeklyCalendar(remaining, current.weekly, now);
    const [next, ...queue] = calendar;
    if (!next) {
      kv.delete("queue");
      return;
    }
    const revision = current.revision + 1;
    kv.put("pending", {
      revision,
      notice: current.notice,
      limits: current.limits,
      queue,
      weekly,
      schedule: { ...next, revision },
    });
    await this.ctx.storage.setAlarm(now + 15000);
    await this.syncSchedule();
  }
  async syncPendingSchedule() {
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
    if (this.env.ASSEMBLY_CONTROL_KEY && !this.ctx.storage.kv.get("pending")) {
      const now = Date.now();
      const current = this.settings(now);
      const { on, start, end, paused, extended, publicationInterval } =
        current.schedule;
      // Existing extended rounds already have an extension marker in the Worker.
      if (
        extended &&
        !publicationInterval &&
        on === votingDay(now).startsAt &&
        windows(current.schedule, now).some((window) => window.end > now)
      ) {
        const revision = current.revision + 1;
        this.ctx.storage.kv.put("pending", {
          ...current,
          revision,
          operation: "refresh-cadence",
          schedule: {
            on,
            start,
            end,
            paused,
            revision,
            publicationInterval: extendedRefreshMinutes,
          },
        });
      }
    }

    if (this.ctx.storage.kv.get("pending"))
      await this.syncSchedule().catch(() =>
        console.error("Voting schedule synchronization pending"),
      );
    await this.advanceCalendar();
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
      queue: this.ctx.storage.kv.get("queue") ?? [],
      weekly: this.ctx.storage.kv.get("weekly") ?? null,
      notice: saved?.notice ?? "",
      welcomeNotice: this.ctx.storage.kv.get("welcomeNotice") ?? null,
      deputyMessagesEnabled:
        this.ctx.storage.kv.get("deputyMessagesEnabled") !== false,
      limits: ratingLimitsAt(now, saved?.limits),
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
    const {
      notice,
      schedule,
      limits,
      publishedAt,
      welcomeNotice,
      deputyMessagesEnabled,
    } = this.settings();
    const pending = this.ctx.storage.kv.get("pending");
    return {
      notice,
      welcomeNotice,
      deputyMessagesEnabled,
      schedule: { ...schedule, limits, publishedAt },
      now: Date.now(),
      pending:
        !!pending &&
        pending.operation !== "refresh-cadence" &&
        pending.operation !== "refresh-interval",
    };
  }
  broadcast(
    state = this.publicState(),
    sockets = this.ctx
      .getWebSockets()
      .filter((socket) => socket.deserializeAttachment()?.assembly !== false),
  ) {
    const message = JSON.stringify(state);
    for (const socket of sockets) {
      try {
        socket.send(message);
      } catch {
        /* Closing tab. */
      }
    }
  }
  broadcastSiteViewers(closingSocket) {
    const now = Date.now();
    const dashboards = this.ctx.getWebSockets("dashboard").filter((socket) => {
      if (socket.readyState !== WebSocket.OPEN) return false;
      if (socket.deserializeAttachment()?.expiresAt > now) return true;
      socket.close(1008, "Dashboard session expired");
      return false;
    });
    if (!dashboards.length) return;
    const siteViewers = this.ctx
      .getWebSockets()
      .filter(
        (socket) =>
          socket !== closingSocket &&
          socket.readyState === WebSocket.OPEN &&
          this.ctx.getTags(socket).length === 0,
      ).length;
    this.broadcast({ siteViewers }, dashboards);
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
    const changingInterval = pending.operation === "refresh-interval";
    let siteUsage;
    let applied = true;
    if (this.env.LOCAL_PREVIEW === "1") {
      const now = Date.now();
      const current = this.settings(now).schedule;
      const windowId =
        pending.operation === "site-limit" || pending.operation === "limits"
          ? current.windowId
          : votingWindowId(current, schedule, now, pending.revision);
      schedule = {
        ...schedule,
        windowId,
        ...(extendsVotingSchedule(current, schedule) ||
        (current.publicationInterval &&
          current.on === schedule.on &&
          current.start === schedule.start &&
          current.end === schedule.end)
          ? { publicationInterval: extendedRefreshMinutes }
          : {}),
      };
      const refreshMinutes = changingInterval
        ? pending.refreshMinutes
        : current.refreshMinutes;
      if (refreshMinutes != null) schedule.refreshMinutes = refreshMinutes;
      if (changingInterval || (!pending.operation && refreshMinutes != null)) {
        const day = votingDay(now).startsAt;
        const used = current.day === day ? current.used : 0;
        schedule = {
          ...schedule,
          day,
          used,
          next: nextSlot(schedule, now, used),
        };
      }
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
        const ack = await this.control({
          ...schedule,
          operation: "schedule",
          ...(changingInterval && { refreshMinutes: pending.refreshMinutes }),
        });
        ({ siteUsage, ...schedule } = ack);
        if (
          !validSchedule(schedule) ||
          schedule.revision !== pending.revision ||
          (changingInterval &&
            (schedule.refreshMinutes ?? null) !== pending.refreshMinutes)
        )
          throw Error("Invalid acknowledgement");
      }
    }
    if (this.ctx.storage.kv.get("pending")?.revision !== pending.revision)
      return applied;
    const previous = this.ctx.storage.kv.get("settings")?.schedule;
    if (validSchedule(previous)) {
      const sameHours =
        schedule.on === previous.on &&
        schedule.start === previous.start &&
        schedule.end === previous.end;
      if (
        extendsVotingSchedule(previous, schedule) ||
        (sameHours && previous.extended)
      )
        schedule = { ...schedule, extended: true };
    }
    if (validSiteUsage(siteUsage)) this.cacheSiteUsage(siteUsage);
    const { revision, notice, limits } = pending;
    this.ctx.storage.kv.put("settings", { revision, notice, limits, schedule });
    if (pending.queue) this.ctx.storage.kv.put("queue", pending.queue);
    if (pending.weekly !== undefined) this.ctx.storage.kv.put("weekly", pending.weekly);
    this.ctx.storage.kv.delete("pending");
    if (this.ctx.storage.kv.get("queue")?.length || this.ctx.storage.kv.get("weekly")) {
      const end = schedule.on && windows(schedule, schedule.on).at(-1)?.end;
      await this.ctx.storage.setAlarm(Math.max(Date.now() + 1, end || 0));
    }
    this.broadcast();
    return applied;
  }
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === publicStream || pathname === base + "/live") {
      const dashboard = pathname === base + "/live";
      const expiresAt = Number(request.headers.get("X-Visitor-Stream-Expires"));
      if (
        dashboard &&
        (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now())
      )
        return new Response(null, { status: 403 });
      const [client, server] = Object.values(new WebSocketPair());
      const tags = dashboard
        ? ["dashboard"]
        : request.headers.get("X-Count-Site-Viewer") === "0"
          ? ["uncounted"]
          : [];
      this.ctx.acceptWebSocket(server, tags);
      if (dashboard) server.serializeAttachment({ assembly: false, expiresAt });
      else
        server.send(
          JSON.stringify({
            ...this.publicState(),
            sitePresence: true,
          }),
        );
      this.broadcastSiteViewers();
      return new Response(null, { status: 101, webSocket: client });
    }
    const settings = this.settings();
    if (pathname === "/api/assembly-time") {
      return Response.json(this.publicState(), {
        headers: {
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }
    if (request.method === "POST") {
      const data = await request.json().catch(() => null);
      if (data?.operation === "deputy-messages") {
        if (
          typeof data.enabled !== "boolean" ||
          typeof data.previousEnabled !== "boolean"
        )
          return new Response(null, { status: 400 });
        const kv = this.ctx.storage.kv;
        const enabled = kv.get("deputyMessagesEnabled") !== false;
        if (data.enabled !== enabled) {
          if (data.previousEnabled !== enabled)
            return new Response(null, { status: 409 });
          kv.put("deputyMessagesEnabled", data.enabled);
          this.broadcast();
        }
        return Response.json(
          { ...this.settings(), now: Date.now() },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
      if (data?.operation === "welcome-notice") {
        if (data.previousNoticeId !== (settings.welcomeNotice?.id ?? null))
          return new Response(null, { status: 409 });
        const kv = this.ctx.storage.kv;
        if (data.welcomeNotice === null) kv.delete("welcomeNotice");
        else {
          const notice = parseWelcomeNotice(data.welcomeNotice);
          if (!notice) return new Response(null, { status: 400 });
          kv.put("welcomeNotice", { id: crypto.randomUUID(), ...notice });
        }
        this.broadcast();
        return Response.json(
          { ...this.settings(), now: Date.now() },
          {
            headers: { "Cache-Control": "no-store" },
          },
        );
      }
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
          this.confirmPublication(publishedAt);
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
      let queue = current.queue;
      let weekly = current.weekly;
      const calendarEdit = data.operation === "calendar" || data.operation === "weekly";
      if (calendarEdit) {
        const now = Date.now();
        if (data.operation === "weekly") {
          if (data.weekly !== null && !validWeekly(data.weekly))
            return new Response(null, { status: 400 });
          weekly = data.weekly;
          data.calendar = [current.schedule, ...current.queue].filter(
            (s) => s.on && windows(s, s.on).at(-1)?.end > now,
          );
        }
        if (!Array.isArray(data.calendar))
          return new Response(null, { status: 400 });
        const items = [];
        for (const item of data.calendar) {
          if (
            !validSchedule(item) ||
            item.on < votingDay(Date.now()).startsAt ||
            item.on > 253402214400000 ||
            votingDay(item.on).startsAt !== item.on ||
            windows(item, item.on).length !== 1 ||
            windows(item, item.on)[0].end <= Date.now()
          )
            return new Response(null, { status: 400 });
          const { on, start, end, paused } = item;
          items.push({ on, start, end, paused });
        }
        items.sort((a, b) => a.on - b.on || a.start - b.start);
        if (
          items.some(
            (item, i) =>
              i && item.on === items[i - 1].on && item.start < items[i - 1].end,
          )
        )
          return new Response(null, { status: 409 });
        const result = weeklyCalendar(items, current.weekly, now, data.operation === "weekly" ? weekly : undefined);
        weekly = result.weekly;
        data.schedule = result.calendar[0] ?? {
          ...current.schedule,
          on: 0,
          paused: false,
        };
        queue = result.calendar.slice(1);
      }
      const { on, start, end, paused } = data.schedule;
      if (
        queue.length &&
        (on > queue[0].on || (on === queue[0].on && end > queue[0].start))
      )
        return new Response(null, { status: 409 });
      if (
        on !== current.schedule.on &&
        on !== 0 &&
        (on < votingDay(Date.now()).startsAt ||
          on > 253402214400000 ||
          votingDay(on).startsAt !== on)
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
          limits: { vote, warning, setAt: Date.now() },
        });
        try {
          await this.syncSchedule();
        } catch {
          return new Response(null, { status: 503 });
        }
      } else if (data.operation === "refresh-interval") {
        if (
          data.refreshMinutes !== null &&
          !validRefreshMinutes(data.refreshMinutes)
        )
          return new Response(null, { status: 400 });
        const schedule = current.schedule;
        this.ctx.storage.kv.put("pending", {
          ...saved,
          notice: current.notice,
          operation: "refresh-interval",
          refreshMinutes: data.refreshMinutes,
          schedule: {
            on: schedule.on,
            start: schedule.start,
            end: schedule.end,
            paused: schedule.paused,
            revision,
          },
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
          queue,
          weekly,
          schedule: { on, start, end, paused, revision },
        });
        await this.ctx.storage.setAlarm(Date.now() + 15000);
        try {
          await this.syncSchedule();
        } catch {
          return new Response(null, { status: 503 });
        }
      } else {
        if (calendarEdit) {
          this.ctx.storage.kv.put("queue", queue);
          this.ctx.storage.kv.put("weekly", weekly);
        }
        this.ctx.storage.kv.put("settings", saved);
        await this.advanceCalendar();
        this.broadcast();
      }
      return Response.json(
        { ...this.settings(), now: Date.now() },
        {
          headers: { "Cache-Control": "no-store" },
        },
      );
    }
    const now = Date.now();
    return Response.json(
      {
        now,
        settings: {
          ...settings,
          pending: !!this.ctx.storage.kv.get("pending"),
          now,
        },
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex",
        },
      },
    );
  }
  webSocketMessage(socket, message) {
    if (this.ctx.getTags(socket).includes("dashboard")) {
      socket.close(1008, "Unsupported Assembly message");
      return;
    }
    // Older tabs may still send these messages during release.
    if (message === "chamber:enter" || message === "chamber:leave") return;
    const assembly = socket.deserializeAttachment()?.assembly !== false;
    if (
      message === "assembly:subscribe" ||
      message === "assembly:unsubscribe"
    ) {
      const subscribed = message === "assembly:subscribe";
      if (assembly === subscribed) return;
      socket.serializeAttachment({ assembly: subscribed });
      if (subscribed) this.broadcast(this.publicState(), [socket]);
    } else {
      socket.close(1008, "Unsupported Assembly message");
    }
  }
  webSocketClose(socket) {
    if (this.ctx.getTags(socket).includes("dashboard")) return;
    this.broadcastSiteViewers(socket);
  }
  webSocketError(socket) {
    this.webSocketClose(socket);
  }
  async alarm() {
    await this.syncPendingSchedule();
    // Let previously collected visitor reports expire on their original schedule.
    const sql = this.ctx.storage.sql;
    if (
      !sql
        .exec(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'recent'",
        )
        .toArray().length
    )
      return;
    sql.exec("DELETE FROM recent WHERE at <= ?", Date.now() - 1800000);
    if (sql.exec("SELECT 1 FROM recent LIMIT 1").toArray().length)
      await this.ctx.storage.setAlarm(
        Math.min(
          (await this.ctx.storage.getAlarm()) ?? Infinity,
          Date.now() + 300000,
        ),
      );
  }
}
export default worker;
