// Local preview entry only. The deployment uses worker.mjs and always verifies Access.
import { route } from "./worker.mjs";
export { Presence, AssemblyChat } from "./worker.mjs";
const worker = {
  fetch(request, env) {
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
