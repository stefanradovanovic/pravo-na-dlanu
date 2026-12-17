export const routineLimit = 6000;
export const emergencyReserve = 1500;
export const summaryLimit = 1500;

// Synchronous operations on the daily Durable Object keep reservations atomic.
export function reserve(kv, id, ceiling, summary = false, critical = false) {
  const limit = summary
    ? summaryLimit
    : routineLimit + (critical ? emergencyReserve : 0);
  const state = kv.get("budget") ?? { spent: 0, open: {} };
  if (state.spent + ceiling > limit || state.open[id]) return false;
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

export function dailyUsage(editing, summaries) {
  const total = editing + summaries;
  return {
    editing,
    summaries,
    total,
    routineRemaining: Math.max(0, routineLimit - editing),
    reserveRemaining: Math.max(
      0,
      emergencyReserve - Math.max(0, editing - routineLimit),
    ),
    summaryRemaining: Math.max(0, summaryLimit - summaries),
    mode:
      total >= 9000
        ? "local"
        : total >= 7500
          ? "priority"
          : total >= 6000
            ? "reduced"
            : "normal",
  };
}
