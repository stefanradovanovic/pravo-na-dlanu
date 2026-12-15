import { DurableObject } from "cloudflare:workers";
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
  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const kv = this.ctx.storage.kv;
    const now = Date.now();
    if (now - (kv.get("arrival") ?? 0) > 60000) kv.put("arrival", now);
    server.send(JSON.stringify({ type: "status", ...kv.get("status") }));
    return new Response(null, { status: 101, webSocket: client });
  }
  pulse(completed, changed, patch, health) {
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
        ? { patch, base: prior.changed ?? 0 }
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
    return sockets.length > 0 || Date.now() - (kv.get("arrival") ?? 0) < 360000;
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
