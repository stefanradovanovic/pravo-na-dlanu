import { DurableObject } from "cloudflare:workers";
import {
  discussionSummary,
  initDiscussion,
  reserveComment,
  updateDiscussion,
} from "./news-discussion.mjs";
import { generateKeys, deliver } from "./news-notifications.mjs";
import { stories, topics } from "../src/lib/news.ts";
export { default } from "./news-worker.mjs";

// One SQLite-backed object per UTC day. Only authenticated AI requests reach this binding.
// Synchronous storage operations keep concurrent reservations atomic across isolates.
export class NewsBudget extends DurableObject {
  // Separate named object, shared across the overnight catch-up.
  rejections(hashes) {
    const kv = this.ctx.storage.kv;
    const now = Date.now();
    const saved = kv.get("rejections") ?? {};
    const recent = Object.entries(saved).filter(
      ([, time]) => time > now - 36 * 3600000,
    );
    const next = Object.fromEntries(
      [...recent, ...hashes.map((hash) => [hash, now])].slice(-1000),
    );
    if (hashes.length || recent.length !== Object.keys(saved).length)
      kv.put("rejections", next);
    return Object.keys(next);
  }

  reserve(id, ceiling) {
    const kv = this.ctx.storage.kv;
    const state = kv.get("budget") ?? { spent: 0, open: {} };
    if (state.spent + ceiling > 8000 || state.open[id]) return false;
    state.open[id] = ceiling;
    state.spent += ceiling;
    kv.put("budget", state);
    return true;
  }

  settle(id, actual) {
    const kv = this.ctx.storage.kv;
    const state = kv.get("budget");
    if (!state?.open[id]) return;
    state.spent += actual - state.open[id];
    delete state.open[id];
    kv.put("budget", state);
  }
}

// One read-only broadcast room. The scheduler supplies heartbeats, so the room
// can hibernate without timers or an application-level ping from every tab.
export class NewsRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    if (!ctx.storage.kv.get("status")) {
      ctx.blockConcurrencyWhile(async () => {
        const [last, changed, health] = await Promise.all([
          env.VESTI.get("vesti-last-success-v1", "json"),
          env.VESTI.get("vesti-changed-v1", "json"),
          env.VESTI.get("vesti-health-v1", "json"),
        ]);
        ctx.storage.kv.put("status", {
          health: health ?? undefined,
          completed: last?.completed ?? 0,
          changed: changed ?? 0,
        });
      });
    }
  }
  async publicKey() {
    const kv = this.ctx.storage.kv;
    if (!kv.get("vapid"))
      await this.ctx.blockConcurrencyWhile(async () => {
        if (!kv.get("vapid")) kv.put("vapid", await generateKeys());
      });
    return kv.get("vapid").publicKey;
  }

  async subscribe(subscription, following) {
    if (!following.every((t) => topics.includes(t))) return false;
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(subscription.endpoint),
    );
    const key =
      "device:" +
      Array.from(new Uint8Array(bytes), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
    const kv = this.ctx.storage.kv;
    const old = kv.get(key);
    if (old && old.subscription.keys.auth !== subscription.keys.auth)
      return false;
    if (!following.length) kv.delete(key);
    else if (JSON.stringify(old?.topics) !== JSON.stringify(following))
      kv.put(key, { subscription, topics: following, created: Date.now() });
    return true;
  }

  async alarm() {
    const storage = this.ctx.storage;
    const kv = storage.kv;
    const [entry] = await storage.list({ prefix: "alert:", limit: 1 });
    if (!entry) return;
    const [key, job] = entry;
    const devices = await storage.list({
      prefix: "device:",
      startAfter: job.cursor,
      limit: 20,
    });
    const vapid = kv.get("vapid");
    await Promise.all(
      Array.from(devices, async ([id, device]) => {
        if (device.created > job.changed) return;
        try {
          const status = await deliver(vapid, device, job.items);
          if (status === 404 || status === 410) kv.delete(id);
          else if (status >= 400) console.warn("News push rejected", status);
        } catch {
          console.warn("News push unavailable");
        }
      }),
    );
    if (devices.size === 20)
      kv.put(key, { ...job, cursor: Array.from(devices.keys()).at(-1) });
    else kv.delete(key);
    if ((await storage.list({ prefix: "alert:", limit: 1 })).size)
      await storage.setAlarm(Date.now() + 100);
  }

  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const kv = this.ctx.storage.kv;
    server.send(JSON.stringify({ type: "status", ...kv.get("status") }));
    return new Response(null, { status: 101, webSocket: client });
  }
  async pulse(completed, changed, patch, health) {
    const kv = this.ctx.storage.kv;
    const prior = kv.get("status") ?? {};
    const status = {
      health:
        health?.checked > (prior.health?.checked ?? 0) ? health : prior.health,
      completed: Math.max(prior.completed ?? 0, completed ?? 0),
      changed: Math.max(prior.changed ?? 0, changed ?? 0),
    };
    if (
      status.health !== prior.health ||
      status.completed !== prior.completed ||
      status.changed !== prior.changed
    )
      kv.put("status", status);
    const sockets = this.ctx.getWebSockets();
    const packet = JSON.stringify({
      type: "status",
      ...status,
      ...(patch && changed > (prior.changed ?? 0)
        ? {
            patch: { days: patch.days, removed: patch.removed },
            base: prior.changed ?? 0,
          }
        : {}),
    });
    for (const socket of sockets) {
      try {
        socket.send(packet);
      } catch {
        try {
          socket.close(1011, "Delivery failed");
        } catch {
          /* Already disconnected. */
        }
      }
    }
    if (
      patch?.additions &&
      changed > prior.changed &&
      kv.get("vapid") &&
      patch.commit &&
      kv.get("lastAlert") !== patch.commit
    ) {
      const added = Object.fromEntries(
        Object.entries(patch.additions).map(([date, indices]) => [
          date,
          indices.map((i) => patch.days[date][i]),
        ]),
      );
      const items = stories(added)
        .sort((a, b) =>
          (b.date + (b.reportedAt ?? "")).localeCompare(
            a.date + (a.reportedAt ?? ""),
          ),
        )
        .filter((s) => s.topics.length)
        .map(({ id, headline, topics }) => ({ id, headline, topics }));
      if (items.length) {
        kv.put("alert:" + changed, { changed, items, cursor: "device:" });
        kv.put("lastAlert", patch.commit);
        await this.ctx.storage.setAlarm(Date.now() + 100);
      }
    }
  }
  webSocketMessage(socket) {
    socket.close(1008, "Read only");
  }
  webSocketClose(socket, code) {
    socket.close(code === 1000 ? 1000 : 1001);
  }
  webSocketError(socket) {
    socket.close(1011, "Connection error");
  }
}

export class NewsDiscussion extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    initDiscussion(ctx.storage.sql);
  }
  update(owner, action, value, nickname) {
    return updateDiscussion(
      this.ctx.storage.sql,
      owner,
      action,
      value,
      nickname,
    );
  }
  summary(owner) {
    return discussionSummary(this.ctx.storage.sql, owner);
  }
  reserve(reader) {
    return reserveComment(this.ctx.storage.sql, reader);
  }
  remove(id) {
    this.ctx.storage.sql.exec("DELETE FROM comments WHERE id = ?", id);
  }
}
