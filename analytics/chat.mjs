import { DurableObject } from "cloudflare:workers";
import {
  assemblyChatHistoryLimit,
  assemblyChatMessageLifetimeMs,
  assemblyChatMessageMaxLength,
  assemblyChatNicknameMaxLength,
  assemblyChatTimeoutMinutes,
} from "../src/lib/assembly-chat.ts";
const sendInterval = 60_000;
const path = "/api/assembly-chat";
const moderatorCookie = "pnd_chat_moderator";
const banDuration = 24 * 60 * 60_000;
const customNickname = new RegExp(
  String.raw`^[\p{L}\d][\p{L}\d _-]{1,${assemblyChatNicknameMaxLength - 1}}$`,
  "u",
);
const numberedGuestName = /^(?:гост|gost)[ _-]*\d+$/iu;
const cookie = (r, key) =>
  r.headers
    .get("Cookie")
    ?.split(/; */)
    .find((v) => v.startsWith(key + "="))
    ?.slice(key.length + 1);

export async function dashboardChatCookie(env, expiresAt, secure) {
  const maxAge = Math.floor((expiresAt - Date.now()) / 1000);
  if (maxAge <= 0) return null;
  const token = crypto.randomUUID();
  await env.CHAT.getByName("assembly").grant(token, expiresAt);
  return `${moderatorCookie}=${token}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}

export async function chatRoute(request, env, authorize) {
  const url = new URL(request.url),
    local = url.hostname === "127.0.0.1" && env.LOCAL_PREVIEW === "1";
  const origin = request.headers.get("Origin");
  const deny = () => new Response(null, { status: 403 });
  const room = env.CHAT.getByName("assembly");
  if (url.pathname === "/admin/analitika/chat/status") {
    if (!(await authorize(request, env))) return deny();
    const headers = { "Cache-Control": "private, no-store" };
    if (request.method === "GET")
      return Response.json(await room.status(), { headers });
    if (request.method !== "POST" || origin !== url.origin) return deny();
    const enabled = url.searchParams.get("enabled");
    if (enabled !== "1" && enabled !== "0")
      return new Response(null, { status: 400, headers });
    return Response.json(await room.setEnabled(enabled === "1"), { headers });
  }
  if (
    url.pathname !== path ||
    !(
      origin === "https://3d.pravonadlanu.com" ||
      (local && /^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
    )
  )
    return deny();
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
    return deny();
  return room.fetch(request);
}
function send(ws, data) {
  try {
    ws.send(JSON.stringify(data));
  } catch {
    /* disconnected */
  }
}
function key(name) {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(
      /[аaдdмmиiнnоoеeрpтtсc0-9 _-]/gu,
      (c) =>
        ({
          а: "a",
          д: "d",
          м: "m",
          и: "i",
          н: "n",
          о: "o",
          е: "e",
          р: "p",
          т: "t",
          с: "c",
          0: "o",
          1: "i",
          " ": "",
          _: "",
          "-": "",
        })[c] ?? c,
    );
}
export class AssemblyChat extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = (q, ...args) => ctx.storage.sql.exec(q, ...args).toArray();
    this.sql(
      "CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT,guest TEXT,name TEXT,body TEXT,at INTEGER,admin INTEGER); CREATE TABLE IF NOT EXISTS limits(guest TEXT PRIMARY KEY,name TEXT,until INTEGER,kind TEXT NOT NULL DEFAULT 'mute'); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,until INTEGER)",
    );
    if (
      !this.sql("PRAGMA table_info(limits)").some(
        (column) => column.name === "kind",
      )
    ) {
      this.sql(
        "ALTER TABLE limits ADD COLUMN kind TEXT NOT NULL DEFAULT 'mute'",
      );
    }
    this.sql(`CREATE TABLE IF NOT EXISTS guest_numbers (
      number INTEGER PRIMARY KEY AUTOINCREMENT,
      guest TEXT NOT NULL UNIQUE
    )`);
    this.sql(
      "CREATE TABLE IF NOT EXISTS send_cooldowns (guest TEXT PRIMARY KEY, next_send_at INTEGER NOT NULL)",
    );
    this.enabled = this.ctx.storage.kv.get("chatEnabled") !== false;
  }
  status() {
    return { enabled: this.enabled };
  }
  setEnabled(enabled) {
    if (enabled === this.enabled) return this.status();
    this.ctx.storage.kv.put("chatEnabled", enabled);
    this.enabled = enabled;
    const now = Date.now();
    for (const socket of this.sockets()) {
      const { guest } = socket.deserializeAttachment();
      send(socket, { enabled, history: this.history(guest, now) });
    }
    return this.status();
  }
  history(guest, now) {
    if (!this.enabled) return [];
    return this.sql(
      "SELECT id,name,body,at,admin,guest=? AS own FROM messages WHERE at>? ORDER BY id DESC LIMIT ?",
      guest,
      now - assemblyChatMessageLifetimeMs,
      assemblyChatHistoryLimit,
    ).reverse();
  }
  nextSendAt(guest) {
    return (
      this.sql(
        "SELECT next_send_at FROM send_cooldowns WHERE guest=?",
        guest,
      )[0]?.next_send_at ?? 0
    );
  }
  guestName(guest) {
    const row =
      this.sql("SELECT number FROM guest_numbers WHERE guest=?", guest)[0] ??
      this.sql(
        "INSERT INTO guest_numbers(guest) VALUES(?) RETURNING number",
        guest,
      )[0];
    return `Гост ${row.number}`;
  }
  async grant(token, until) {
    this.sql("INSERT INTO sessions VALUES(?,?)", token, until);
    await this.schedule();
  }
  async schedule() {
    if ((await this.ctx.storage.getAlarm()) === null)
      await this.ctx.storage.setAlarm(Date.now() + 60000);
  }
  async alarm() {
    const now = Date.now();
    this.sql(
      "DELETE FROM messages WHERE at<=?",
      now - assemblyChatMessageLifetimeMs,
    );
    this.trimHistory();
    this.sql("DELETE FROM limits WHERE until>0 AND until<=?", now);
    const expiredSessions = this.sql(
      "DELETE FROM sessions WHERE until<=? RETURNING token",
      now,
    );
    if (expiredSessions.length) {
      for (const socket of this.sockets()) {
        const { until } = socket.deserializeAttachment();
        if (until && until <= now) socket.close(4002, "expired");
      }
    }
    this.sql("DELETE FROM send_cooldowns WHERE next_send_at<=?", now);
    if (
      this.sql(
        "SELECT 1 FROM messages UNION ALL SELECT 1 FROM limits WHERE until>0 UNION ALL SELECT 1 FROM sessions UNION ALL SELECT 1 FROM send_cooldowns LIMIT 1",
      ).length
    )
      await this.ctx.storage.setAlarm(now + 60000);
  }
  trimHistory() {
    this.sql(
      "DELETE FROM messages WHERE id < (SELECT id FROM messages ORDER BY id DESC LIMIT 1 OFFSET ?)",
      assemblyChatHistoryLimit - 1,
    );
  }
  sockets() {
    return this.ctx.getWebSockets().filter((w) => w.readyState === 1);
  }
  broadcast(data) {
    for (const w of this.sockets()) send(w, data);
  }
  presence() {
    const now = Date.now();
    const guests = new Set();
    const moderators = [];
    for (const socket of this.sockets()) {
      const { guest, until } = socket.deserializeAttachment();
      guests.add(guest);
      if (until > now) moderators.push(socket);
    }
    for (const socket of moderators) send(socket, { count: guests.size });
  }
  restrictions() {
    return this.sql(
      "SELECT guest, name, until, CASE WHEN until=0 THEN 'ban' ELSE kind END AS kind FROM limits WHERE until=0 OR until>?",
      Date.now(),
    );
  }
  fetch(r) {
    const old = cookie(r, "chatGuest"),
      guest = /^[a-f0-9-]{36}$/.test(old) ? old : crypto.randomUUID();
    const token = cookie(r, moderatorCookie);
    const until =
      this.sql("SELECT until FROM sessions WHERE token=?", token ?? "")[0]
        ?.until ?? 0;
    const admin = until > Date.now();
    const [client, w] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(w);
    const banned =
      !admin &&
      this.sql(
        "SELECT 1 FROM limits WHERE guest=? AND (until=0 OR (kind='ban' AND until>?))",
        guest,
        Date.now(),
      ).length > 0;
    const guestName = banned || admin ? null : this.guestName(guest);
    w.serializeAttachment({
      guest,
      guestName,
      until,
      token: admin ? token : null,
    });
    if (banned) w.close(4003, "ban");
    else {
      send(w, {
        ...this.status(),
        admin,
        guestName,
        nextSendAt: admin ? 0 : this.nextSendAt(guest),
        now: Date.now(),
        messages: this.history(guest, Date.now()),
        limits: admin ? this.restrictions() : [],
      });
      this.presence();
    }
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: {
        "Set-Cookie":
          "chatGuest=" +
          guest +
          "; Path=" +
          path +
          "; HttpOnly; SameSite=Strict; Max-Age=31536000" +
          (this.env.LOCAL_PREVIEW === "1" ? "" : "; Secure"),
      },
    });
  }
  webSocketClose(w, code) {
    w.close(code === 4001 || code === 4003 ? code : 1000);
    this.presence();
  }
  async webSocketMessage(w, raw) {
    // Bound repeated invalid frames before parsing or reading SQLite.
    const state = w.deserializeAttachment();
    if (Date.now() - (state.windowStart ?? 0) >= 1000) {
      state.windowStart = Date.now();
      state.frames = 0;
    }
    if (++state.frames > 12) return w.close(4008, "slow down");
    w.serializeAttachment(state);
    const fail = (error) => send(w, { error });
    if (typeof raw !== "string" || raw.length > 2048)
      return fail("Неисправна порука.");
    let p;
    try {
      p = JSON.parse(raw);
    } catch {
      return;
    }
    if (!p || typeof p !== "object") return;
    const { guest, until } = w.deserializeAttachment(),
      now = Date.now(),
      admin = until > now;
    if (until && !admin) return w.close(4002, "expired");
    if (p.action === "send") {
      if (!this.enabled) {
        send(w, { enabled: false });
        return;
      }
      const nextSendAt = admin ? 0 : this.nextSendAt(guest);
      if (nextSendAt > now) {
        send(w, { nextSendAt });
        return;
      }
      if (
        !admin &&
        this.sql(
          "SELECT 1 FROM limits WHERE guest=? AND (until=0 OR until>?)",
          guest,
          now,
        ).length
      )
        return fail("Слање порука вам је ограничено.");
      const customName =
        typeof p.name === "string" ? p.name.trim().normalize("NFKC") : "";
      const name = admin
        ? "admin"
        : customName || (state.guestName ?? this.guestName(guest));
      const body =
        typeof p.body === "string" ? p.body.replace(/\r\n/g, "\n").trim() : "";
      if (
        !admin &&
        customName &&
        (!customNickname.test(customName) ||
          numberedGuestName.test(customName) ||
          /admin|mode[pr]ato[pr]/.test(key(customName)))
      )
        return fail(
          `Изаберите други надимак (2–${assemblyChatNicknameMaxLength} знака).`,
        );
      if (
        !body ||
        body.length > assemblyChatMessageMaxLength ||
        /[\p{Cc}\p{Cf}]/u.test(
          body.replace(/\p{RGI_Emoji_Tag_Sequence}|[\n\u200d]/gv, ""),
        )
      )
        return fail(
          `Унесите до ${assemblyChatMessageMaxLength} знакова без контролних знакова.`,
        );
      const recent = this.sql(
        "SELECT guest,name,at FROM messages WHERE at>?",
        now - assemblyChatMessageLifetimeMs,
      );
      if (
        !admin &&
        customName &&
        recent.some((m) => m.guest !== guest && key(m.name) === key(name))
      )
        return fail("Надимак је заузет.");
      const [message] = this.sql(
        "INSERT INTO messages(guest,name,body,at,admin) VALUES(?,?,?,?,?) RETURNING id,name,body,at,admin",
        guest,
        name,
        body,
        now,
        +admin,
      );
      this.trimHistory();
      const own = { message: { ...message, own: 1 } };
      if (!admin) {
        own.nextSendAt = now + sendInterval;
        this.sql(
          "INSERT OR REPLACE INTO send_cooldowns VALUES(?,?)",
          guest,
          own.nextSendAt,
        );
      }
      for (const peer of this.sockets()) {
        if (peer === w)
          send(peer, {
            ...own,
            sent: true,
            customName: admin ? null : customName,
          });
        else if (peer.deserializeAttachment().guest === guest) send(peer, own);
        else send(peer, { message });
      }
      await this.schedule();
      return;
    }
    if (!admin) return fail("Радња је доступна модератору.");
    if (p.action === "logout") {
      const { token } = w.deserializeAttachment();
      this.sql("DELETE FROM sessions WHERE token=?", token);
      for (const peer of this.sockets())
        if (peer.deserializeAttachment().token === token) {
          peer.serializeAttachment({
            ...peer.deserializeAttachment(),
            until: 0,
            token: null,
          });
          peer.close(4002, "logout");
        }
      return;
    }
    if (p.action === "lift" && typeof p.guest === "string")
      this.sql("DELETE FROM limits WHERE guest=?", p.guest);
    else {
      if (!Number.isSafeInteger(p.id)) return;
      const m = this.sql(
        "SELECT * FROM messages WHERE id=? AND at>?",
        p.id,
        now - assemblyChatMessageLifetimeMs,
      )[0];
      if (!m) return fail("Порука је истекла.");
      if (p.action === "delete") {
        this.sql("DELETE FROM messages WHERE id=?", p.id);
        this.broadcast({ deleted: p.id });
        return;
      }
      if (m.admin) return;
      if (p.action === "ban" || p.action === "mute") {
        if (
          p.action === "mute" &&
          !assemblyChatTimeoutMinutes.includes(p.minutes)
        )
          return;
        this.ctx.storage.transactionSync(() => {
          this.sql(
            "INSERT OR REPLACE INTO limits(guest,name,until,kind) VALUES(?,?,?,?)",
            m.guest,
            m.name,
            now + (p.action === "ban" ? banDuration : p.minutes * 60_000),
            p.action,
          );
          this.sql("DELETE FROM messages WHERE id=?", p.id);
        });
        this.broadcast({ deleted: p.id });
      } else if (p.action !== "kick") return;
      for (const peer of this.sockets()) {
        const a = peer.deserializeAttachment();
        if (a.guest !== m.guest || a.until > now) continue;
        if (p.action === "mute")
          send(peer, { error: "Утишани сте на " + p.minutes + " мин." });
        else peer.close(p.action === "ban" ? 4003 : 4001, p.action);
      }
    }
    for (const peer of this.sockets())
      if (peer.deserializeAttachment().until > now)
        send(peer, { limits: this.restrictions() });
    await this.schedule();
  }
}
