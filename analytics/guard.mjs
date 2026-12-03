const pattern = "pravonadlanu.com/live-presence";
const script = "pravo-live";
export const cutoff = 70000;

export function totalRequests(result) {
  const accounts = result.data?.viewer?.accounts;
  if (result.errors?.length || accounts?.length !== 1) throw Error("analytics");
  return [
    "workersInvocationsAdaptive",
    "pagesFunctionsInvocationsAdaptiveGroups",
  ].reduce((total, key) => {
    const rows = accounts[0][key];
    if (!Array.isArray(rows)) throw Error("analytics");
    for (const row of rows) {
      const count = row.sum?.requests;
      if (!Number.isSafeInteger(count) || count < 0) throw Error("analytics");
      total += count;
    }
    return total;
  }, 0);
}

export function cloudflare(env) {
  const routes = "/zones/" + env.ZONE_ID + "/workers/routes";
  async function request(path, method = "GET", body) {
    const response = await fetch(
      "https://api.cloudflare.com/client/v4" + path,
      {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: "Bearer " + env.USAGE_GUARD_TOKEN,
          "Content-Type": "application/json",
        },
        body: body && JSON.stringify(body),
      },
    );
    if (!response.ok) throw Error(path === "/graphql" ? "analytics" : "routes");
    const result = await response.json();
    if (result.success === false) throw Error("routes");
    return result;
  }
  return {
    async count(day) {
      const query = `{viewer{accounts(filter:{accountTag:"${env.ACCOUNT_ID}"}) {
        workersInvocationsAdaptive(limit:1,filter:{date:"${day}"}){sum{requests}}
        pagesFunctionsInvocationsAdaptiveGroups(limit:1,filter:{date:"${day}"}){sum{requests}}
      }}}`;
      return totalRequests(await request("/graphql", "POST", { query }));
    },
    async route() {
      const matches = (await request(routes)).result.filter(
        (r) => r.pattern === pattern,
      );
      if (
        matches.length !== 1 ||
        (matches[0].script && matches[0].script !== script)
      )
        throw Error("routes");
      return matches[0];
    },
    async set(id, paused) {
      // A matching route without a script falls through to static Pages.
      await request(
        routes + "/" + encodeURIComponent(id),
        "PUT",
        paused ? { id, pattern } : { id, pattern, script },
      );
    },
  };
}

export async function reconcile(api, store, now) {
  const day = new Date(now).toISOString().slice(0, 10);
  const previous = store.get("guard") ?? {};
  let state = { ...previous, checked: now, error: null };
  try {
    const requests = await api.count(day);
    const paused = requests >= cutoff || previous.stopDay === day;
    // Persist the latch before changing the route, including across failed writes.
    state = {
      ...state,
      day,
      requests,
      stopDay: paused ? day : previous.stopDay,
    };
    store.put("guard", state);
    let route = await api.route();
    if (!route.script && !previous.managed)
      throw Error("routes");
    if (Boolean(route.script) === paused) {
      state.managed = true;
      store.put("guard", state);
      await api.set(route.id, paused);
      route = await api.route();
      if (Boolean(route.script) === paused) throw Error("routes");
    }
    state = {
      ...state,
      paused,
      managed: paused,
      stopDay: paused ? day : null,
      verified: now,
    };
  } catch (error) {
    state.error = ["analytics", "routes", "missing"].includes(error.message)
      ? error.message
      : "unavailable";
  }
  store.put("guard", state);
  return state;
}
