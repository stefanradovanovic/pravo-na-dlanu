// Production readers share a hibernating room. Local previews use the HTTP fallback.
const endpoint = "wss://pnd-vesti-editor.almostlogical-stefan.workers.dev/live";

export function newsConnection(
  receive: (packet: unknown) => void,
  fallback: () => void,
) {
  let socket: WebSocket | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let ready = false;
  let enabled = false;

  function reset() {
    clearTimeout(watchdog);
    clearTimeout(retry);
    const previous = socket;
    socket = undefined;
    ready = false;
    previous?.close();
  }
  function lost() {
    reset();
    if (!enabled || document.hidden) return;
    fallback();
    const delay = Math.min(900000, 15000 * 2 ** Math.min(6, failures++));
    retry = setTimeout(connect, delay + Math.random() * 5000);
  }
  function connect() {
    if (!enabled || document.hidden) return;
    if (location.hostname !== "pravonadlanu.com" || !window.WebSocket) {
      fallback();
      return;
    }
    try {
      const ws = new WebSocket(endpoint);
      socket = ws;
      watchdog = setTimeout(lost, 10000);
      ws.onmessage = (event) => {
        if (ws !== socket) return;
        try {
          const packet = JSON.parse(event.data);
          if (packet?.type !== "status") throw Error("Unexpected live packet");
          receive(packet);
        } catch {
          lost();
          return;
        }
        if (ready) failures = 0;
        ready = true;
        clearTimeout(watchdog);
        // The timer broadcasts every five minutes, even when there are no new stories.
        watchdog = setTimeout(lost, 8 * 60000);
      };
      ws.onerror = ws.onclose = () => {
        if (ws === socket) lost();
      };
    } catch {
      lost();
    }
  }
  return {
    setActive(active: boolean) {
      if (enabled !== active) {
        enabled = active;
        if (enabled) connect();
        else reset();
      }
    },
    get polling() {
      return !socket;
    },
  };
}
