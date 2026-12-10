import type { Schedule } from "./live-voting";
import type { AssemblyWelcomeNotice } from "./assembly-welcome-notice";
import { assemblyViewOnly } from "./assembly-site";

type AssemblyMessage = {
  now?: number;
  schedule?: Schedule;
  notice?: string;
  welcomeNotice?: AssemblyWelcomeNotice | null;
  deputyMessagesEnabled?: boolean;
  pending?: boolean;
  sitePresence?: boolean;
};

type AssemblyListener = (data: AssemblyMessage, received: number) => void;

const previewPort = process.env.NEXT_PUBLIC_ASSEMBLY_PREVIEW_PORT;
export const localAssemblyWorker = `127.0.0.1:${previewPort || (assemblyViewOnly ? 8787 : 8788)}`;
export function localAssemblyPreview() {
  return (
    location.hostname === "127.0.0.1" &&
    (process.env.NODE_ENV === "development" || Boolean(previewPort))
  );
}

const assemblyListeners = new Set<AssemblyListener>();
let started = false;
let socket: WebSocket | undefined;
let reconnect: number | undefined;
let retry = 0;
let sitePresence = false;
let assemblySubscribed = true;
let latestState: { data: AssemblyMessage; received: number } | undefined;

function syncAssemblySubscription() {
  const subscribed = assemblyListeners.size > 0;
  if (
    !sitePresence ||
    subscribed === assemblySubscribed ||
    socket?.readyState !== WebSocket.OPEN
  )
    return;
  socket.send(subscribed ? "assembly:subscribe" : "assembly:unsubscribe");
  assemblySubscribed = subscribed;
  if (!subscribed) latestState = undefined;
}

function resetConnection() {
  socket = undefined;
  sitePresence = false;
  assemblySubscribed = true;
  latestState = undefined;
}

function connect() {
  if (document.hidden || socket || reconnect !== undefined) return;
  const origin = localAssemblyPreview()
    ? `ws://${localAssemblyWorker}`
    : [
          "pravonadlanu.com",
          "www.pravonadlanu.com",
          "3d.pravonadlanu.com",
        ].includes(location.hostname)
      ? "wss://pravonadlanu.com"
      : "";
  if (!origin) return;
  const connection = new WebSocket(origin + "/api/assembly-live");
  socket = connection;
  connection.onmessage = (event) => {
    if (socket !== connection) return;
    const received = Date.now();
    const data: AssemblyMessage = JSON.parse(event.data);
    retry = 0;
    if (data.sitePresence === true) {
      sitePresence = true;
      syncAssemblySubscription();
    }
    if (typeof data.now === "number" && assemblySubscribed) {
      latestState = { data, received };
    }
    for (const listener of assemblyListeners) listener(data, received);
  };
  connection.onclose = () => {
    if (socket !== connection) return;
    resetConnection();
    reconnect = window.setTimeout(
      () => {
        reconnect = undefined;
        connect();
      },
      Math.min(300000, 30000 * 2 ** retry++),
    );
  };
}

function disconnect() {
  window.clearTimeout(reconnect);
  reconnect = undefined;
  const connection = socket;
  resetConnection();
  connection?.close();
}

function syncVisibility() {
  if (document.hidden) disconnect();
  else connect();
}

export function startSitePresence() {
  if (started) return;
  started = true;
  if (typeof window.BroadcastChannel !== "undefined") {
    const dashboard = new window.BroadcastChannel("dashboard-presence");
    dashboard.onmessage = ({ data }) => {
      if (data !== "refresh" || document.hidden) return;
      disconnect();
      connect();
    };
  }
  document.addEventListener("visibilitychange", syncVisibility);
  window.addEventListener("pageshow", connect);
  window.addEventListener("pagehide", disconnect);
  window.addEventListener("online", connect);
  connect();
}

export function subscribeAssemblyLive(listener: AssemblyListener) {
  assemblyListeners.add(listener);
  if (latestState) listener(latestState.data, latestState.received);
  syncAssemblySubscription();
  startSitePresence();
  return () => {
    assemblyListeners.delete(listener);
    syncAssemblySubscription();
  };
}
