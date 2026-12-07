import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ChartNoAxesColumnIncreasing,
  Clock,
  Gauge,
  LayoutDashboard,
  Megaphone,
  Scale,
  Users,
  Vote,
} from "lucide-react";
import { buttonVariants } from "../src/components/ui/button";
import { votingDay } from "../src/lib/assembly-voting-week";
import { period, statusAt } from "../src/lib/live-voting";
import { Controls } from "./controls.jsx";
import { HallPollControls } from "./hall-polls.jsx";

const number = new Intl.NumberFormat("sr-Cyrl-RS");
const analyticsUrl =
  "https://analytics.google.com/analytics/web/#/a335039124p567197254/realtime/pages";
const sections = [
  { id: "overview", label: "Преглед", icon: LayoutDashboard },
  { id: "hours", label: "Време гласања", icon: Clock },
  { id: "publish", label: "Резултати Велике сале", icon: ChartNoAxesColumnIncreasing },
  { id: "site-usage", label: "Лимит сајта", icon: Gauge },
  { id: "limits", label: "Лимити по кориснику", icon: Users },
  { id: "message", label: "Обавештење", icon: Megaphone },
  { id: "hall-polls", label: "Анкете у холу", icon: Vote },
  { id: "office-polls", label: "Анкете у кабинету", icon: Vote },
];

function Sidebar({ ready }) {
  const [section, setSection] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const onHashChange = () => setSection(location.hash.slice(1));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return (
    <aside className="dashboard-sidebar">
      <div className="dashboard-brand">
        <span className="dashboard-brand-mark">
          <Scale size={19} />
        </span>
        <span>
          <strong>Право на длану</strong>
          <small>Администрација</small>
        </span>
      </div>
      <nav aria-label="Одељци контролне табле">
        <ul>
          {(ready ? sections : sections.slice(0, 1)).map(
            ({ id, label, icon: Icon }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  aria-current={
                    (section || "overview") === id ? "location" : undefined
                  }
                >
                  <Icon size={17} aria-hidden="true" />
                  {label}
                </a>
              </li>
            ),
          )}
        </ul>
      </nav>
    </aside>
  );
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
        label="Гласање данас"
        value={votingStatus}
        description={
          settings?.pending
            ? "Чекамо потврду система за гласање."
            : scheduled
              ? `${period(settings.schedule)} · српско време`
              : settings
                ? "Нема заказаног термина."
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

function useSiteViewers() {
  const [viewers, setViewers] = useState(null);
  const [viewerStatus, setViewerStatus] = useState("Повезивање…");
  useEffect(() => {
    let socket;
    let retry;
    function connect() {
      if (document.hidden || socket || retry !== undefined) return;
      const connection = new WebSocket(
        location.origin.replace(/^http/, "ws") + "/admin/analitika/live",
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
  }, []);
  return { viewers, viewerStatus };
}

function Dashboard() {
  const [settings, setSettings] = useState(window.dashboardSettings);
  const [stale, setStale] = useState(false);
  const viewers = useSiteViewers();
  const ready = Boolean(settings);

  useEffect(() => {
    let busy = false;
    function syncSettings() {
      setSettings(window.dashboardSettings);
    }
    async function refresh() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const response = await fetch("/admin/analitika/data", {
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
  }, []);

  useEffect(() => {
    if (ready && location.hash) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
  }, [ready]);

  return (
    <div className="dashboard-shell">
      <Sidebar ready={ready} />
      <main className="dashboard-main" id="overview">
        <h1>Контролна табла</h1>
        <p className="dashboard-intro">
          Посете сајту и управљање гласањем у Скупштини.
        </p>
        <Overview settings={settings} {...viewers} />
        {stale && (
          <p className="dashboard-alert" role="status">
            Веза је прекинута. Подешавања могу бити застарела. Покушавамо
            поново.
          </p>
        )}
        {ready ? (
          <Controls settings={settings} />
        ) : (
          !stale && <p role="status">Учитавање подешавања…</p>
        )}
        <HallPollControls />
        <HallPollControls room="office" />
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
