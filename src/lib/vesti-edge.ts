import { localClock } from "./news";
import { timelineSchema, archiveMonths, type Timeline } from "./timeline-model";
import { timelineView, type TimelineView } from "./timeline-view";

interface Storage {
  getWithMetadata?(
    key: string,
  ): Promise<{ value: string | null; metadata: { commit?: string } | null }>;
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl: number },
  ): Promise<void>;
}
export interface Context {
  request: Request;
  env: {
    VESTI?: Storage;
    ASSETS: { fetch(request: Request): Promise<Response> };
  };
  next(): Promise<Response>;
  waitUntil(promise: Promise<unknown>): void;
}

const source =
  "https://raw.githubusercontent.com/stefanradovanovic/pravo-na-dlanu/master/content/political-timeline.json";
const interval = 900_000;

async function markReader(store: Storage, now: number) {
  if (localClock(new Date(now)).time < "08:00") return;
  const previous = Number(await store.get("vesti-reader-v1"));
  if (!previous || now - previous >= 480000)
    await store.put("vesti-reader-v1", String(now), { expirationTtl: 960 });
}
function validEdition(raw: string | null) {
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 && value <= Date.now()
    ? value
    : undefined;
}

export async function latest(
  ctx: Context,
  read = fetch,
): Promise<Timeline | undefined> {
  return (await snapshot(ctx, read))?.data;
}

async function snapshot(ctx: Context, read = fetch) {
  const store = ctx.env.VESTI;
  if (!store) return;
  let previous:
    { data: Timeline; version: number; stale?: boolean } | undefined;
  let changed: number | undefined;
  let commit: string | undefined;
  try {
    const [saved, stamp] = await Promise.all([
      store.get("timeline-v1"),
      (store.getWithMetadata
        ? store.getWithMetadata("vesti-changed-v1")
        : store
            .get("vesti-changed-v1")
            .then((value) => ({ value, metadata: null }))
      ).catch(() => undefined),
    ]);
    changed = validEdition(stamp?.value ?? null);
    commit = stamp?.metadata?.commit;
    if (saved) {
      const { checked, data, version } = JSON.parse(saved);
      previous = { data: timelineSchema.parse(data), version: version ?? 0 };
      if (checked > Date.now() - interval && (!changed || version >= changed))
        return previous;
    }
  } catch {
    console.warn("Cannot read Vesti snapshot");
  }
  try {
    const now = Date.now();
    // A moving branch can still return the previous JSON after a successful push.
    const revision =
      changed &&
      now - changed < interval &&
      commit &&
      /^[a-f0-9]{40}$/.test(commit)
        ? source.replace("/master/", "/" + commit + "/")
        : source;
    const result = await read(
      revision +
        "?window=" +
        Math.floor(now / interval) +
        (changed ? "&edition=" + changed : ""),
      { redirect: "manual", signal: AbortSignal.timeout(3500) },
    );
    if (!result.ok) throw Error("Source status " + result.status);
    const data = timelineSchema.parse(await result.json());
    ctx.waitUntil(
      store
        .put(
          "timeline-v1",
          JSON.stringify({ checked: now, data, version: changed }),
        )
        .catch(() => console.warn("Cannot save Vesti snapshot")),
    );
    return { data, version: changed ?? 0, stale: false };
  } catch (error) {
    console.warn(
      "Vesti refresh failed",
      error instanceof Error
        ? error.name + ": " + error.message.slice(0, 160)
        : "",
    );
    return previous && { ...previous, stale: true };
  }
}

export function renderPage(
  shell: string,
  view: TimelineView,
  version?: number,
) {
  const start = shell.indexOf('<div id="hronologija">');
  const end = shell.indexOf('<span hidden="" id="timeline-end">', start);
  if (start < 0 || end < 0) throw Error("Missing Vesti template markers");
  const index = JSON.stringify({
    items: view.items,
    edition: view.edition,
    version,
  })
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const header = shell.slice(0, start);
  const archive =
    view.canonical.startsWith("/vesti/") && view.canonical !== "/vesti/stampa";
  const head = archive
    ? header
        .replaceAll(
          '"https://pravonadlanu.com/vesti"',
          '"https://pravonadlanu.com' + view.canonical + '"',
        )
        .replaceAll(
          "Вести | Право на длану",
          "Вести — " + view.label + " | Право на длану",
        )
    : header;
  return (
    head +
    `<div id="hronologija" data-live-index="${index}">${view.html}</div>` +
    shell.slice(end)
  );
}

export function sitemap(xml: string, data: Timeline) {
  const links = archiveMonths(data)
    .slice(1)
    .map(
      (m) => `<url><loc>https://pravonadlanu.com/vesti/${m.month}</loc></url>`,
    )
    .join("\n");
  return xml
    .replace(
      /<url>\s*<loc>https:\/\/pravonadlanu\.com\/vesti\/\d{4}-\d{2}<\/loc>\s*<\/url>/g,
      "",
    )
    .replace("</urlset>", links + "</urlset>");
}

function edgeCache() {
  return (globalThis.caches as (CacheStorage & { default?: Cache }) | undefined)
    ?.default;
}

async function serveFeed(ctx: Context, origin: string) {
  const cache = edgeCache();
  // One public entry per location. Reader input never creates additional cache keys.
  const key = new Request(origin + "/vesti/feed.json");
  const requested = Number(ctx.request.headers.get("X-Vesti-Min-Edition"));
  const minimum =
    Number.isSafeInteger(requested) && requested > 0 && requested <= Date.now()
      ? requested
      : 0;
  const hit = await cache?.match(key).catch(() => undefined);
  if (hit && Number(hit.headers.get("X-Vesti-Edition")) >= minimum) {
    const response = new Response(hit.body, hit);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Vesti-Cache", "HIT");
    return response;
  }
  const feed = await snapshot(ctx);
  if (!feed) return ctx.next();
  const response = Response.json(feed.data, {
    headers: {
      "Cache-Control": "private, no-store",
      "X-Vesti-Edition": String(feed.version),
      "X-Vesti-Cache": "MISS",
    },
  });
  if (cache && feed.version >= minimum && !feed.stale) {
    const shared = response.clone();
    shared.headers.set("Cache-Control", "public, max-age=60");
    ctx.waitUntil(
      cache
        .put(key, shared)
        .catch(() => console.warn("Cannot cache Vesti feed")),
    );
  }
  return response;
}

export async function serve(ctx: Context) {
  const url = new URL(ctx.request.url);
  const xml = url.pathname === "/sitemap.xml";
  if (url.pathname === "/vesti/status.json") {
    try {
      const store = ctx.env.VESTI;
      const visible =
        ctx.request.headers.get("Sec-Fetch-Site") === "same-origin" &&
        ctx.request.headers.get("X-Vesti-Reader") === "visible";
      const cache = edgeCache();
      // Normalize query parameters and separate passive requests from reader heartbeats.
      const key = new Request(
        url.origin +
          "/vesti/status.json?audience=" +
          (visible ? "reader" : "public"),
      );
      const cached = await cache?.match(key).catch(() => undefined);
      if (cached) return cached;
      if (store && visible)
        ctx.waitUntil(
          markReader(store, Date.now()).catch(() =>
            console.warn("Cannot record Vesti activity"),
          ),
        );
      const [raw, changed, scan] = await Promise.all([
        store?.get("vesti-last-success-v1"),
        store && store.get("vesti-changed-v1").then(validEdition),
        store?.get("vesti-health-v1"),
      ]);
      const info = scan ? JSON.parse(scan) : null;
      const health =
        info &&
        Number.isSafeInteger(info.checked) &&
        info.checked > 0 &&
        info.checked <= Date.now() &&
        ["idle", "fallback", "reviewed", "partial"].includes(info.editor) &&
        Number.isInteger(info.unavailable) &&
        info.unavailable >= 0
          ? {
              checked: info.checked,
              editor: info.editor,
              unavailable: info.unavailable,
            }
          : undefined;

      const completed = raw && JSON.parse(raw).completed;
      const valid =
        Number.isSafeInteger(completed) &&
        completed > 0 &&
        completed <= Date.now();
      const status = Response.json(
        { completed: valid ? completed : null, changed, health },
        { headers: { "Cache-Control": "public, max-age=90" } },
      );
      if (cache)
        ctx.waitUntil(
          cache
            .put(key, status.clone())
            .catch(() => console.warn("Cannot cache Vesti status")),
        );
      return status;
    } catch {
      return Response.json(
        { completed: null },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
  }
  if (url.pathname === "/vesti/feed.json") return serveFeed(ctx, url.origin);
  const match = /^\/vesti(?:\/(stampa|\d{4}-\d{2}))?\/?$/.exec(url.pathname);
  if (!xml && !match) return ctx.next();
  const current = await snapshot(ctx);
  if (!current) return ctx.next();
  const { data, version } = current;
  const selection = match?.[1] ?? "";
  const view = xml ? undefined : timelineView(data, selection);
  if (!xml && !view)
    return new Response("Нема вести за овај месец.", { status: 404 });
  if (view && selection && view.canonical === "/vesti") {
    url.pathname = "/vesti";
    return Response.redirect(url.href, 302);
  }
  url.pathname = xml
    ? "/sitemap.xml"
    : selection === "stampa"
      ? "/vesti/stampa"
      : "/vesti";
  url.search = "";
  const asset = await ctx.env.ASSETS.fetch(new Request(url));
  if (!asset.ok) return ctx.next();
  const body = await asset.text();
  const headers = new Headers(asset.headers);
  for (const name of [
    "etag",
    "content-length",
    "content-encoding",
    "last-modified",
  ])
    headers.delete(name);
  headers.set("Cache-Control", "no-store");
  try {
    return new Response(
      view ? renderPage(body, view, version) : sitemap(body, data),
      {
        headers,
      },
    );
  } catch {
    console.error("Invalid Vesti template");
    return ctx.next();
  }
}
