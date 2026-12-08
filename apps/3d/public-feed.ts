import { siteOrigin } from "../../src/lib/social-metadata";

const resultParameters = ["term", "week", "period", "close"] as const;
type Feed = "/api/assembly-results" | "/api/assembly-time" | "/law-titles.json";

export async function readPublicFeed(request: Request, path: Feed) {
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }
  const upstream = new URL(path, siteOrigin);
  if (path === "/api/assembly-results") {
    const incoming = new URL(request.url).searchParams;
    for (const key of resultParameters) {
      const value = incoming.get(key);
      if (value !== null) upstream.searchParams.set(key, value);
    }
  }
  try {
    const response = await fetch(upstream, {
      redirect: "manual",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6500),
    });
    if (response.status >= 300 && response.status < 400)
      return new Response(null, {
        status: 502,
        headers: { "Cache-Control": "no-store" },
      });
    const headers = new Headers({
      "Cache-Control": response.headers.get("Cache-Control") ?? "no-store",
    });
    const contentType = response.headers.get("Content-Type");
    if (contentType) headers.set("Content-Type", contentType);
    return new Response(response.body, { status: response.status, headers });
  } catch (error) {
    console.error("Could not read public Assembly feed", path, error);
    return new Response(null, {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
