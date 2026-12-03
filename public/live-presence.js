const key = "pnd-presence";
function visitor() {
  const now = Date.now();
  try {
    const old = JSON.parse(localStorage.getItem(key) || "null");
    const id = old && now - old.at < 1800000 ? old.id : crypto.randomUUID();
    localStorage.setItem(key, JSON.stringify({ id, at: now }));
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

(() => {
  const local =
    location.hostname === "127.0.0.1" &&
    document.querySelector("script[data-local-presence]");
  if (!local && location.hostname !== "pravonadlanu.com") return;
  let socket;
  let id = "";
  let retry = 0;
  let next = 0;
  function stop() {
    const old = socket;
    socket = undefined;
    old?.close();
  }
  function report() {
    const ignored = document.cookie.split("; ").includes("pnd_ignore=1");
    if (
      document.hidden ||
      (ignored && !location.pathname.startsWith("/institucije/skupstina"))
    ) {
      stop();
      return;
    }
    // Signing into the dashboard changes whether this tab counts as a visitor.
    // Replace the connection now instead of missing updates until the next tick.
    if (ignored && id && socket) stop();
    if (!socket && Date.now() >= next) {
      id = ignored ? "" : visitor();
      const ws = new WebSocket(
        (local ? "ws://127.0.0.1:8788" : "wss://" + location.host) +
          "/live-presence",
      );
      socket = ws;
      ws.onmessage = (event) => {
        if (socket !== ws) return;
        document.documentElement.dataset.assemblyState = JSON.stringify({
          ...JSON.parse(event.data),
          received: Date.now(),
        });
        window.dispatchEvent(new Event("assembly-notice"));
      };
      ws.onopen = report;
      ws.onclose = () => {
        if (socket !== ws) return;
        socket = undefined;
        next = Date.now() + Math.min(300000, 30000 * 2 ** retry++);
      };
    }
    if (socket?.readyState === WebSocket.OPEN) {
      if (ignored) return;
      if (Date.now() - next > 300000) retry = 0;
      try {
        localStorage.setItem(key, JSON.stringify({ id, at: Date.now() }));
      } catch {}
      socket.send(JSON.stringify({ id, path: location.pathname }));
    }
  }

  report();
  window.setInterval(report, 30000);
  document.addEventListener("visibilitychange", report);
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", report);
  window.navigation?.addEventListener("currententrychange", report);
})();
