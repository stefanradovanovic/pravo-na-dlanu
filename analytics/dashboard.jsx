import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  Gauge,
  Newspaper,
  Scale,
  Users,
  Vote,
} from "lucide-react";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "../src/components/ui/select";
import { buttonVariants } from "../src/components/ui/button";
import { votingDay } from "../src/lib/assembly-voting-week";
import { period, statusAt } from "../src/lib/live-voting";
import { Controls } from "./controls.jsx";
import { HallPollControls } from "./hall-polls.jsx";
import { DeputyInbox } from "./deputy-inbox.jsx";
import { NewsPins } from "./news-pins.jsx";
import { NewsTopics } from "./news-topics.jsx";

const number = new Intl.NumberFormat("sr-Cyrl-RS");
const analyticsUrl =
  "https://analytics.google.com/analytics/web/#/a335039124p567197254/realtime/pages";
const rooms = [
  { id: "hours", label: "Велика сала", icon: Scale },
  { id: "hall-polls", label: "Централни хол", icon: Users },
  { id: "office-polls", label: "Кабинет председника", icon: Vote },
  { id: "news", label: "Вести", icon: Newspaper },
];
const assemblyRooms = rooms.filter(({ id }) => id !== "news");
const roomOptions = assemblyRooms.map(({ id, label }) => ({
  value: id,
  label,
}));
function navigate(id) {
  if (location.hash === "#" + id) return;
  window.scrollTo(0, 0);
  history.pushState(null, "", "#" + id);
  window.dispatchEvent(new Event("hashchange"));
}
function Metric({ label, value, description, icon: Icon, children, live }) {
  return (
    <div className="dashboard-card dashboard-metric">
      <dt>
        <Icon size={18} aria-hidden="true" />
        {label}
      </dt>
      <dd>
        <div
          className="dashboard-metric-value"
          id={live ? "site-viewers" : undefined}
        >
          {value}
        </div>
        <p>{description}</p>
        {children}
      </dd>
    </div>
  );
}

function Overview({ settings, viewers, viewerStatus }) {
  const state = settings && statusAt(settings.schedule, settings.now);
  const scheduled =
    settings && settings.schedule.on === votingDay(settings.now).startsAt;
  const usage = settings?.siteUsage;
  const votingStatus =
    !settings || settings.pending
      ? "—"
      : state.open
        ? "Отворено"
        : state.paused
          ? "Паузирано"
          : state.scheduled
            ? "Заказано"
            : "Затворено";

  return (
    <dl className="dashboard-metrics">
      <Metric
        label="Посетиоци на сајту"
        value={viewers === null ? "—" : number.format(viewers)}
        description={viewerStatus}
        icon={Users}
        live
      >
        <a
          href={analyticsUrl}
          className={buttonVariants({ variant: "link", size: "sm" })}
        >
          Посете по страницама <ArrowUpRight aria-hidden="true" />
        </a>
      </Metric>
      <Metric
        label="Гласање"
        value={votingStatus}
        description={
          settings?.pending
            ? "Чекамо потврду система за гласање."
            : scheduled
              ? `${period(settings.schedule)} · српско време`
              : settings
                ? state.message
                : "Учитавање распореда…"
        }
        icon={Vote}
      />
      <Metric
        label="Прихваћене радње"
        value={usage ? number.format(usage.total) : "—"}
        description={
          usage
            ? `Од ${number.format(usage.limit)} · оцене и опомене`
            : "Оцене и опомене у данашњем термину."
        }
        icon={Gauge}
      />
    </dl>
  );
}

function useSiteViewers(enabled) {
  const [viewers, setViewers] = useState(null);
  const [viewerStatus, setViewerStatus] = useState("Повезивање…");
  useEffect(() => {
    if (!enabled) return;
    let socket;
    let retry;
    function connect() {
      if (document.hidden || socket || retry !== undefined) return;
      const connection = new WebSocket(
        location.origin.replace(/^http/, "ws") + "/admin/live",
      );
      socket = connection;
      connection.onmessage = ({ data }) => {
        if (socket !== connection) return;
        const { siteViewers } = JSON.parse(data);
        if (Number.isSafeInteger(siteViewers) && siteViewers >= 0) {
          setViewers(siteViewers);
          setViewerStatus("Уживо · активне картице");
        }
      };
      connection.onclose = () => {
        if (socket !== connection) return;
        socket = undefined;
        setViewers(null);
        setViewerStatus("Веза је прекинута. Повезивање…");
        retry = setTimeout(() => {
          retry = undefined;
          connect();
        }, 15000);
      };
    }
    function disconnect() {
      clearTimeout(retry);
      retry = undefined;
      const connection = socket;
      socket = undefined;
      connection?.close();
    }
    function syncVisibility() {
      if (document.hidden) {
        disconnect();
        setViewers(null);
        setViewerStatus("Повезивање…");
      } else connect();
    }
    connect();
    document.addEventListener("visibilitychange", syncVisibility);
    window.addEventListener("pagehide", disconnect);
    window.addEventListener("pageshow", syncVisibility);
    return () => {
      disconnect();
      document.removeEventListener("visibilitychange", syncVisibility);
      window.removeEventListener("pagehide", disconnect);
      window.removeEventListener("pageshow", syncVisibility);
    };
  }, [enabled]);
  return { viewers, viewerStatus };
}

function Dashboard() {
  const [settings, setSettings] = useState(window.dashboardSettings);
  const [stale, setStale] = useState(false);
  const ready = Boolean(settings);
  const [hash, setHash] = useState(() => location.hash.slice(1));
  const room = rooms.find((item) => item.id === hash) ?? rooms[0];
  const news = room.id === "news";
  const [inbox, setInbox] = useState(hash === "deputy-messages");
  useEffect(() => {
    if (!ready || room.id !== "hours") return;

    const anchor =
      hash === "chat"
        ? "assembly-chat-control"
        : hash === "deputy-messages"
          ? "inbox"
          : hash;
    if (anchor && anchor !== "hours")
      document.getElementById(anchor)?.scrollIntoView();
  }, [hash, ready, room.id]);
  const viewers = useSiteViewers(!news);

  useEffect(() => {
    if (news) return;
    let busy = false;
    function syncSettings() {
      setSettings(window.dashboardSettings);
    }
    async function refresh() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const response = await fetch("/admin/data", {
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw Error();
        const { settings } = await response.json();
        const previous = window.dashboardSettings;
        if (
          !previous ||
          settings.revision > previous.revision ||
          (settings.revision === previous.revision &&
            settings.now >= previous.now)
        ) {
          window.dashboardSettings = settings;
          window.dispatchEvent(new Event("dashboard-settings"));
        }
        setStale(false);
      } catch {
        setStale(true);
      } finally {
        busy = false;
      }
    }
    window.addEventListener("dashboard-settings", syncSettings);
    document.addEventListener("visibilitychange", refresh);
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("dashboard-settings", syncSettings);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [news]);

  useEffect(() => {
    const change = () => {
      const next = location.hash.slice(1);
      setHash(next);
      setInbox(next === "deputy-messages");
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  return (
    <div className="dashboard-shell">
      <nav aria-label="Контролна табла" className="dashboard-toolbar">
        <div className="dashboard-brand">
          <Scale size={20} />
          <strong>Право на длану</strong>
        </div>
        <div className="room-picker">
          <Select
            value={news ? null : room.id}
            items={roomOptions}
            onValueChange={(id) => {
              if (id) navigate(id);
            }}
          >
            <SelectTrigger aria-label="Просторија">
              <SelectValue placeholder="Скупштина" />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {assemblyRooms.map(({ id, label }) => (
                <SelectItem key={id} value={id}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <a
          className={buttonVariants({
            variant: news ? "secondary" : "ghost",
            size: "sm",
          })}
          href="#news"
          aria-current={news ? "page" : undefined}
        >
          <Newspaper size={16} />
          Вести
        </a>
      </nav>
      <main className="dashboard-main" id="overview">
        <p>Контролна табла · {news ? "Уредништво" : "Скупштина"}</p>
        <h1>{room.label}</h1>
        {stale && !news && (
          <p className="dashboard-alert" role="status">
            Веза је прекинута. Подешавања могу бити застарела. Покушавамо
            поново.
          </p>
        )}
        {room.id === "news" ? (
          <>
            <NewsPins />
            <NewsTopics />
          </>
        ) : room.id !== "hours" ? (
          <HallPollControls
            serverNow={settings?.now}
            key={room.id}
            room={room.id === "office-polls" ? "office" : "hall"}
          />
        ) : ready ? (
          <>
            <Overview settings={settings} {...viewers} />
            <Controls settings={settings} />
            <details
              id="inbox"
              className="dashboard-card inbox-panel"
              open={inbox}
              onToggle={(event) => setInbox(event.currentTarget.open)}
            >
              <summary>Поруке посланицима</summary>
              {inbox && <DeputyInbox />}
            </details>
          </>
        ) : (
          !stale && <p role="status">Учитавање подешавања…</p>
        )}
      </main>
    </div>
  );
}

if (typeof BroadcastChannel !== "undefined") {
  const channel = new BroadcastChannel("dashboard-presence");
  channel.postMessage("refresh");
  channel.close();
}

createRoot(document.getElementById("dashboard")).render(<Dashboard />);
