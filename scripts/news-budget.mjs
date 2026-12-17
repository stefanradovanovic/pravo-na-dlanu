export const summaryLimit = 1500;

// Synchronous operations on the daily Durable Object keep reservations atomic.
export function reserve(kv, id, ceiling, summary = false) {
  const state = kv.get("budget") ?? { spent: 0, open: {} };
  if (state.spent + ceiling > (summary ? summaryLimit : 8000) || state.open[id])
    return false;
  state.open[id] = ceiling;
  state.spent += ceiling;
  kv.put("budget", state);
  return true;
}

export function settle(kv, id, actual) {
  const state = kv.get("budget");
  if (!state?.open[id]) return;
  state.spent += actual - state.open[id];
  delete state.open[id];
  kv.put("budget", state);
  return state.spent;
}
