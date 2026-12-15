import { DurableObject } from "cloudflare:workers";
export { default } from "./news-worker.mjs";

// One SQLite-backed object per UTC day. Only authenticated AI requests reach this binding.
// Synchronous storage operations keep concurrent reservations atomic across isolates.
export class NewsBudget extends DurableObject {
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
