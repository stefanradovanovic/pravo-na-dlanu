"use client";

import {
  useEffect,
  Component,
  useRef,
  useMemo,
  useState,
  startTransition,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  PageIndex,
  PageIndexDrawer,
  type IndexGroup,
} from "@/components/page-index";
import { Button } from "@/components/ui/button";
import {
  archiveMonths,
  timelineDate,
  type Timeline,
} from "@/lib/timeline-model";
import {
  hourHeading,
  reportCount,
  type TimelineView,
} from "@/lib/timeline-view";
import { useRanking } from "./use-ranking";
import {
  age,
  inNewsDay,
  isPinned,
  relatedById,
  stories,
  type Story,
} from "@/lib/news";
import { normalizePersonName } from "@/lib/search";
import { LegacyDateLink } from "./legacy-date-link";
import { NewsControls, type Filter, type Order } from "./news-controls";
import { NewsRows } from "./news-story";
import {
  loadList,
  storeList,
  useNewsPins,
  useList,
  useReadingMarker,
  useArchive,
} from "./use-news";

type Edition = NonNullable<TimelineView["edition"]>;
type Snapshot = Pick<TimelineView, "items" | "edition"> & { version?: number };

function ArchiveLayout({
  items,
  onJump,
  children,
  html,
}: {
  items: IndexGroup[];
  onJump?: (id: string) => void;
  children?: ReactNode;
  html?: string;
}) {
  const index = {
    items,
    onJump,
    contentId: "hronologija",
    barId: "izbor-datuma",
    title: "Изабери датум",
    label: "Архива по датумима",
  };
  return (
    <>
      <div id={index.barId} className="page-index-trigger timeline-date-bar">
        <PageIndexDrawer {...index} />
      </div>
      <div className="timeline-layout">
        <PageIndex {...index} jumpOnGroupOpen />
        {html !== undefined ? (
          <div
            id="hronologija"
            suppressHydrationWarning
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <div id="hronologija">{children}</div>
        )}
        <span hidden id="timeline-end" />
      </div>
    </>
  );
}

export function LiveArchive(props: Snapshot & { html: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // Keep the server-rendered stories readable while React yields to header taps.
    startTransition(() => setMounted(true));
  }, []);
  const snapshot = useMemo(() => {
    if (!mounted) return;
    const slot = document.querySelector<HTMLElement>(
      "#hronologija[data-live-index]",
    );
    const raw = slot?.dataset.liveIndex;
    if (!raw) return props;
    const live: Snapshot = JSON.parse(raw);
    return { ...live, html: slot.innerHTML };
  }, [mounted, props]);
  if (!snapshot?.edition)
    return (
      <ArchiveLayout
        items={snapshot?.items ?? props.items}
        html={snapshot?.html ?? props.html}
      />
    );
  return (
    <Feed
      key={snapshot.edition.month}
      initial={snapshot.edition}
      version={snapshot.version}
      items={snapshot.items}
    />
  );
}

function monthData(archive: Timeline, month: string) {
  return Object.fromEntries(
    Object.entries(archive).filter(([date]) => date.startsWith(month)),
  );
}

// Capture the visible story immediately before React inserts new rows.
class ReadingPosition extends Component<{
  archive?: Timeline;
  children: ReactNode;
}> {
  getSnapshotBeforeUpdate(previous: Readonly<typeof this.props>) {
    if (previous.archive === this.props.archive || !window.scrollY) return null;
    const row =
      document.querySelector(".timeline-event[data-reading]") ??
      Array.from(document.querySelectorAll(".timeline-event")).find(
        (el) => el.getBoundingClientRect().bottom > 0,
      );
    return row && { row, top: row.getBoundingClientRect().top };
  }
  componentDidUpdate(
    _previous: unknown,
    _state: unknown,
    anchor: ReturnType<ReadingPosition["getSnapshotBeforeUpdate"]>,
  ) {
    if (anchor?.row.isConnected)
      window.scrollBy({
        top: anchor.row.getBoundingClientRect().top - anchor.top,
        behavior: "instant",
      });
  }
  render() {
    return this.props.children;
  }
}

function DayRows({
  target,
  reports,
  ...props
}: React.ComponentProps<typeof NewsRows> & { target: string }) {
  // Anchor the last visible hour to a story so live arrivals don't push it out.
  const [through, setThrough] = useState("");
  const more = useRef<HTMLDivElement>(null);
  const last = reports.findLastIndex(
    (s) => s.id === through || s.id === target || s.mergedIds?.includes(target),
  );
  const next = reports.findIndex((_, i) => i > last && hourHeading(reports, i));
  const nextId = reports[next]?.id;
  useEffect(() => {
    if (!nextId || !more.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) startTransition(() => setThrough(nextId));
      },
      { rootMargin: "0px 0px 300px" },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [nextId]);
  return (
    <>
      <NewsRows
        {...props}
        reports={nextId ? reports.slice(0, next) : reports}
      />
      {nextId && (
        <div ref={more} className="flex justify-center py-4">
          <Button variant="outline" onClick={() => setThrough(nextId)}>
            Прикажи још
          </Button>
        </div>
      )}
    </>
  );
}

function Feed({
  initial,
  items,
  version,
}: {
  initial: Edition;
  items: IndexGroup[];
  version?: number;
}) {
  const [query, search] = useState("");
  const [filter, select] = useState<Filter>("Све");
  const [order, setOrder] = useState<Order>("Најновије");
  const ranked = order !== "Најновије";
  const terms = normalizePersonName(query);
  const filtering = !!terms || filter !== "Све";
  const { archive, full, now, failed } = useArchive(
    filtering,
    initial.latest,
    initial.data,
    version,
    initial.month,
  );
  const bookmarks = useList("saved"),
    read = useList("read");
  const pins = useNewsPins(now, initial.latest);
  const [previous] = useState(() => new Set(loadList("seen-" + initial.month)));
  const [notice, notify] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function save(id: string, aliases: string[] = []) {
    const removing = [id, ...aliases].some((key) =>
      bookmarks.values.includes(key),
    );
    bookmarks.toggle(id, aliases);
    notify(removing ? "Вест је уклоњена из сачуваних." : "Вест је сачувана.");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => notify(""), 3000);
  }
  useReadingMarker();
  const edition = useMemo(() => {
    if (!archive || !initial.latest) return initial;
    const month = Object.keys(archive).sort().at(-1)?.slice(0, 7);
    if (!month || month < initial.month) return initial;
    return { month, latest: true, data: monthData(archive, month) };
  }, [archive, initial]);
  const initialIds = useMemo(
    () => new Set(stories(initial.data).map((s) => s.id)),
    [initial],
  );
  const current = useMemo(() => stories(edition.data), [edition]);
  const ids = useMemo(() => new Set(current.map((s) => s.id)), [current]);
  const all = useMemo(
    () => (archive ? stories(archive) : current),
    [archive, current],
  );
  const related = useMemo(() => relatedById(all), [all]);
  const candidates = useMemo(() => {
    if (ranked) return all.filter((s) => inNewsDay(s, pins.day));
    return filtering ? all : current;
  }, [all, current, ranked, filtering, pins.day]);
  const ranking = useRanking(candidates, ranked);
  const { pinned, chronological, visible } = useMemo(() => {
    const words = terms.split(" ");
    function matches(s: Story) {
      if (!filtering) return true;
      if (!words.every((t) => s.search.includes(t))) return false;
      return (
        filter !== "Сачувано" ||
        [s.id, ...(s.mergedIds ?? [])].some((id) =>
          bookmarks.values.includes(id),
        )
      );
    }
    const include = (s: Story) => !isPinned(s, pins.ids) && matches(s);
    const chronological = (filtering ? all : current).filter(include);
    return {
      chronological,
      pinned: pins.ids.length
        ? all.filter((s) => isPinned(s, pins.ids) && matches(s))
        : [],
      visible: ranked ? ranking.reports.filter(include) : chronological,
    };
  }, [
    terms,
    filtering,
    filter,
    bookmarks.values,
    pins.ids,
    all,
    current,
    ranked,
    ranking.reports,
  ]);
  const count = pinned.length + visible.length;
  const byDate = useMemo(() => {
    const result: Record<string, Story[]> = {};
    for (const s of chronological) (result[s.date] ??= []).push(s);
    return result;
  }, [chronological]);
  const months = useMemo(() => archiveMonths(byDate), [byDate]);
  const index = useMemo(() => {
    if (!filtering && !pinned.length && edition === initial) return items;
    const list: IndexGroup[] = months.map(({ id, label, days }, i) => ({
      id,
      label,
      initiallyOpen: i === 0,
      children: days.map((day) => ({
        id: day.id,
        label: day.label + " · " + byDate[day.date].length,
      })),
    }));
    if (!filtering && archive)
      for (const m of archiveMonths(archive).slice(1))
        list.push({ id: m.id, label: m.label, href: "/vesti/" + m.month });
    if (!filtering && !full) {
      for (const item of items)
        if (item.href && !list.some((m) => m.id === item.id)) list.push(item);
    }
    return list;
  }, [
    pinned.length,
    filtering,
    months,
    byDate,
    items,
    archive,
    edition,
    initial,
    full,
  ]);
  const currentIndex = index.findIndex(
    (group) => group.id === "mesec-" + edition.month,
  );
  const updated = current.find((s) => s.reportedAt);
  const elapsed = updated && age(updated, now);
  const live =
    edition.latest && !failed && elapsed !== undefined && elapsed < 60;
  const isNew = (s: Story) =>
    (ids.has(s.id) && !initialIds.has(s.id)) ||
    (previous.size > 0 && ids.has(s.id) && !previous.has(s.id));
  useEffect(() => {
    storeList("seen-" + edition.month, [...ids]);
  }, [ids, edition.month]);
  const [target, setTarget] = useState(() => location.hash.slice(1));
  const selectedDay =
    current.find((s) => s.id === target || s.mergedIds?.includes(target))
      ?.date ??
    (target.startsWith("dan-") && byDate[target.slice(4)]
      ? target.slice(4)
      : months[0]?.days[0]?.date);
  useEffect(() => {
    const sync = () => setTarget(location.hash.slice(1));
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const resolvedHash = useRef<string>("");
  useEffect(() => {
    function open() {
      const id = location.hash.slice(1);
      const survivor = current.find((s) => s.mergedIds?.includes(id));
      const row = document.getElementById(survivor?.id ?? id);
      resolvedHash.current = row ? id : "";
      if (!row) return;
      if (id.startsWith("vest-")) {
        const details = row.querySelector("details");
        if (details) details.open = true;
      }
      if (/^(vest|dan|mesec)-/.test(id)) row.scrollIntoView();
    }
    if (!target) resolvedHash.current = "";
    else if (resolvedHash.current !== target) open();
  }, [edition, current, target]);
  function reset() {
    setOrder("Најновије");
    select("Све");
    search("");
  }
  const rowProps = {
    related,
    read: read.values,
    saved: bookmarks.values,
    isNew,
    save,
    markRead: read.toggle,
    pins,
  };
  const top = pinned.length > 0 && (
    <section className="timeline-month">
      <div className="timeline-day">
        <h2>Закачене вести</h2>
        <NewsRows reports={pinned} ranked {...rowProps} />
      </div>
    </section>
  );
  return (
    <ReadingPosition archive={archive}>
      {edition.latest && <LegacyDateLink />}
      <NewsControls
        {...{ query, search, filter, select }}
        order={order}
        setOrder={setOrder}
        latest={initial.latest}
        saved={bookmarks.values.length}
      />
      {(read.temporary || bookmarks.temporary) && (
        <p>
          Чување у прегледачу није доступно. Измене важе до затварања странице.
        </p>
      )}
      {failed && (
        <p className="news-results" role="status">
          Провера нових вести тренутно није доступна.
        </p>
      )}
      {pins.error && <p role="alert">{pins.error}</p>}
      {filtering && (
        <div className="news-results">
          <span aria-live="polite">
            {reportCount(count)}
            {ranked
              ? " у дневном избору"
              : full
                ? " у архиви"
                : " у овом месецу"}
          </span>
          <Button variant="link" size="sm" onClick={reset}>
            Прикажи све
          </Button>
        </div>
      )}
      <div className="news-confirmation" role="status">
        {notice}
      </div>
      <ArchiveLayout
        items={index}
        onJump={(id) => {
          // The drawer resolves its focus target immediately after this callback.
          flushSync(() => {
            setOrder("Најновије");
            setTarget(id);
          });
        }}
      >
        {(filtering || ranked || selectedDay === months[0]?.days[0]?.date) &&
          top}
        {count === 0 ? (
          <div className="news-empty">
            {filter === "Сачувано" && !bookmarks.values.length
              ? "Означи вест обележивачем да би је сачувао у овом прегледачу."
              : "Нема вести за овај избор."}
          </div>
        ) : null}
        {ranked && visible.length > 0 && (
          <section className="timeline-month">
            <div className="timeline-day">
              <h2
                aria-live="polite"
                title={
                  ranking.status ??
                  "Збир коментара и реакција · Од 06:00 до 06:00 (српско време)"
                }
              >
                {ranking.status ?? "Најпопуларније · од 06:00"}
              </h2>
              <NewsRows reports={visible} ranked {...rowProps} />
            </div>
          </section>
        )}
        {!ranked &&
          months.map((m) => (
            <section
              id={m.id}
              key={m.id}
              className="timeline-month"
              aria-label={m.label}
            >
              {m.days
                .filter((day) => filtering || day.date === selectedDay)
                .map((day) => (
                  <section
                    key={day.id}
                    className="timeline-day"
                    data-index-entry=""
                    tabIndex={-1}
                    id={day.id}
                    aria-labelledby={day.id + "-naslov"}
                  >
                    <h2 id={day.id + "-naslov"}>
                      {live && day.date === updated?.date && (
                        <strong className="news-live">Уживо</strong>
                      )}
                      <time dateTime={day.date}>{timelineDate(day.date)}</time>
                    </h2>
                    {filtering ? (
                      <NewsRows reports={byDate[day.date]} {...rowProps} />
                    ) : (
                      <DayRows
                        target={target}
                        reports={byDate[day.date]}
                        {...rowProps}
                      />
                    )}
                  </section>
                ))}
            </section>
          ))}
        {!ranked && !filtering && (
          <nav className="timeline-archive-links" aria-label="Архива вести">
            {index.map((m, i) =>
              m.href && Math.abs(currentIndex - i) === 1 ? (
                <a key={m.id} href={m.href}>
                  {m.label}
                </a>
              ) : null,
            )}
            {/* Cloudflare replaces the printed HTML on a document request. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/vesti/stampa">Све вести за штампу</a>
          </nav>
        )}
      </ArchiveLayout>
    </ReadingPosition>
  );
}
