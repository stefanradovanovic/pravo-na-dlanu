// Local preview entry only. The deployment uses worker.mjs and always verifies Access.
import { route } from "./worker.mjs";
export { Presence, AssemblyChat } from "./worker.mjs";
const worker = {
  async fetch(request, env) {
    if (new URL(request.url).pathname === "/vesti/feed.json")
      return fetch("http://127.0.0.1:3000/vesti/feed.json");
    if (
      new URL(request.url).pathname === "/admin/news-pins" &&
      request.headers.get("Origin") === "http://127.0.0.1:3000" &&
      new URL(request.url).hostname === "127.0.0.1"
    ) {
      const headers = new Headers(request.headers);
      headers.set("Origin", new URL(request.url).origin);
      const response =
        request.method === "OPTIONS"
          ? new Response(null)
          : await route(new Request(request, { headers }), env, () => true);
      response.headers.set(
        "Access-Control-Allow-Origin",
        "http://127.0.0.1:3000",
      );
      response.headers.set("Access-Control-Allow-Headers", "Content-Type");
      response.headers.set("Access-Control-Allow-Methods", "GET, POST");
      return response;
    }
    if (new URL(request.url).pathname === "/api/news-pins") {
      return route(request, env).then((response) => {
        response.headers.set("Access-Control-Allow-Origin", "*");
        return response;
      });
    }
    if (
      new URL(request.url).pathname === "/api/assembly-live" &&
      /^http:\/\/127\.0\.0\.1:\d+$/.test(request.headers.get("Origin"))
    ) {
      const headers = new Headers(request.headers);
      headers.set("Origin", new URL(request.url).origin);
      request = new Request(request, { headers });
    }
    return route(request, env, (r) =>
      new URL(r.url).hostname === "127.0.0.1" ? Date.now() + 86400000 : false,
    );
  },
};
export default worker;
