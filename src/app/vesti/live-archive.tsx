"use client";

import {
  Fragment,
  useEffect,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ArrowUp } from "lucide-react";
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
import { age, ago, localClock, stories, type Story } from "@/lib/news";
import { normalizePersonName } from "@/lib/search";
import { LegacyDateLink } from "./legacy-date-link";
import { NewsControls, type Filter } from "./news-controls";
import { NewsStory } from "./news-story";
import {
  loadList,
  storeList,
  useList,
  useReadingMarker,
  useArchive,
} from "./use-news";

type Edition = NonNullable<TimelineView["edition"]>;
type Snapshot = Pick<TimelineView, "items" | "edition"> & { version?: number };
const subscribe = () => () => {};

function ArchiveLayout({
  items,
  children,
  html,
}: {
  items: IndexGroup[];
  children?: ReactNode;
  html?: string;
}) {
  const index = {
    items,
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
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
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

function Feed({
  initial,
  items,
  version,
}: {
  initial: Edition;
  items: IndexGroup[];
  version?: number;
}) {
  const [edition, setEdition] = useState(initial);
  const [query, search] = useState("");
  const [filter, select] = useState<Filter>("Све");
  const terms = normalizePersonName(query);
  const filtering = !!terms || filter !== "Све";
  const onLanding = useCallback(
    (data: Timeline) => {
      const month = Object.keys(data).sort().at(-1)?.slice(0, 7);
      if (initial.latest && month && month >= initial.month)
        setEdition({ data: monthData(data, month), month, latest: true });
    },
    [initial],
  );
  const { archive, full, now, failed, completed, health } = useArchive(
    filtering,
    initial.latest,
    initial.data,
    version,
    onLanding,
  );
  const bookmarks = useList("saved"),
    following = useList("topics"),
    read = useList("read");
  const [previous] = useState(() => new Set(loadList("seen-" + initial.month)));
  const [arrivals, setArrivals] = useState<string[]>([]);
  useReadingMarker();
  const current = useMemo(() => stories(edition.data), [edition]);
  const ids = useMemo(() => new Set(current.map((s) => s.id)), [current]);
  const latestMonth =
    archive && Object.keys(archive).sort().at(-1)?.slice(0, 7);
  const pending = useMemo(() => {
    if (
      !archive ||
      !latestMonth ||
      !edition.latest ||
      latestMonth < edition.month
    )
      return;
    const data = monthData(archive, latestMonth);
    if (JSON.stringify(data) === JSON.stringify(edition.data)) return;
    const added = stories(data).filter((s) => !ids.has(s.id));
    return { data, month: latestMonth, added };
  }, [archive, edition, ids, latestMonth]);
  const all = useMemo(
    () =>
      archive
        ? stories({ ...archive, ...edition.data }).filter(
            (s) =>
              !pending ||
              (s.date.slice(0, 7) <= edition.month &&
                (!s.date.startsWith(edition.month) || ids.has(s.id))),
          )
        : current,
    [archive, edition, current, ids, pending],
  );
  const visible = useMemo(() => {
    if (!filtering) return current;
    return all.filter((s) => {
      if (!terms.split(" ").every((t) => s.search.includes(t))) return false;
      if (filter === "Сачувано") return bookmarks.values.includes(s.id);
      if (filter === "Пратим")
        return s.topics.some((t) => following.values.includes(t));
      return filter === "Све" || s.topics.includes(filter);
    });
  }, [
    terms,
    filtering,
    current,
    all,
    filter,
    bookmarks.values,
    following.values,
  ]);
  const byDate = useMemo(() => {
    const result: Record<string, Story[]> = {};
    for (const s of visible) (result[s.date] ??= []).push(s);
    return result;
  }, [visible]);
  const months = useMemo(() => archiveMonths(byDate), [byDate]);
  const index = useMemo(() => {
    if (!filtering && edition === initial) return items;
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
  }, [filtering, months, byDate, items, archive, edition, initial, full]);
  const currentIndex = index.findIndex(
    (group) => group.id === "mesec-" + edition.month,
  );
  const checked = completed ? localClock(new Date(completed)) : undefined;
  const updated = visible.find((s) => s.reportedAt);
  const elapsed = updated && age(updated, now);
  const live =
    edition.latest && !failed && elapsed !== undefined && elapsed < 60;
  const isNew = (s: Story) =>
    arrivals.includes(s.id) ||
    (previous.size > 0 && ids.has(s.id) && !previous.has(s.id));
  const firstNew = current.find(isNew);
  useEffect(() => {
    storeList("seen-" + edition.month, [...ids]);
  }, [ids, edition.month]);
  useEffect(() => {
    function open() {
      const id = location.hash.slice(1);
      const row = document.getElementById(id);
      if (!row) return;
      if (id.startsWith("vest-")) {
        const details = row.querySelector("details");
        if (details) details.open = true;
      }
      if (/^(vest|dan|mesec)-/.test(id)) row.scrollIntoView();
    }
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [edition]);
  function reset() {
    select("Све");
    search("");
  }
  function apply() {
    if (!pending) return;
    reset();
    setArrivals(pending.added.map((s) => s.id));
    setEdition({ data: pending.data, month: pending.month, latest: true });
    history.replaceState(history.state, "", location.pathname);
    window.scrollTo({ top: 0 });
  }
  const status = (
    <div className="news-head">
      {live && <strong className="news-live">Уживо</strong>}
      {updated && (
        <span>
          Последња објава ·{" "}
          {elapsed === undefined
            ? updated.date.split("-").reverse().join(".") +
              ". у " +
              updated.reportedAt
            : ago(elapsed)}
        </span>
      )}
      {edition.latest && checked && completed && (
        <time
          dateTime={new Date(completed).toISOString()}
          title="Последња провера извора · српско време"
        >
          Последња провера ·{" "}
          {checked.date !== now.date &&
            checked.date.split("-").reverse().join(".") + ". у "}
          {checked.time}
        </time>
      )}
      {edition.latest && health && (
        <>
          {health.unavailable > 0 && (
            <span>Недоступни извори · {health.unavailable}</span>
          )}
          <span role="status">
            Обрада вести ·{" "}
            {
              {
                reviewed: "завршена",
                partial: "делимична",
                fallback: "само основна провера",
                idle: "нема нових наслова за обраду",
              }[health.editor]
            }
          </span>
        </>
      )}
      {failed && <span>Провера нових вести тренутно није доступна.</span>}
    </div>
  );
  return (
    <>
      {edition.latest && <LegacyDateLink />}
      <NewsControls
        {...{ query, search, filter, select }}
        following={following.values}
        follow={following.toggle}
        saved={bookmarks.values.length}
      />
      {(read.temporary || bookmarks.temporary || following.temporary) && (
        <p>
          Чување у прегледачу није доступно. Измене важе до затварања странице.
        </p>
      )}
      {filtering && (
        <div className="news-results">
          <span aria-live="polite">
            {reportCount(visible.length)}
            {full ? " у архиви" : " у овом месецу"}
          </span>
          <Button variant="link" size="sm" onClick={reset}>
            Прикажи све
          </Button>
        </div>
      )}
      {pending && (
        <div className="news-update" aria-live="polite">
          <Button onClick={apply}>
            <ArrowUp />
            {pending.added.length
              ? pending.added.length === 1
                ? "1 нова вест"
                : "Нове вести · " + pending.added.length
              : "Прикажи измене"}
          </Button>
        </div>
      )}
      {visible.length === 0 ? (
        <div className="news-empty">
          {filter === "Пратим" && !following.values.length
            ? "Изабери тему и притисни „Прати тему“ да би овде видео њене вести."
            : filter === "Сачувано" && !bookmarks.values.length
              ? "Означи вест обележивачем да би је сачувао у овом прегледачу."
              : "Нема вести за овај избор."}
        </div>
      ) : null}
      <ArchiveLayout items={index}>
        {months.map((m) => (
          <section
            id={m.id}
            key={m.id}
            className="timeline-month"
            aria-label={m.label}
          >
            {m === months[0] && status}
            {m.days.map((day) => (
              <section
                key={day.id}
                className="timeline-day"
                data-index-entry=""
                tabIndex={-1}
                id={day.id}
                aria-labelledby={day.id + "-naslov"}
              >
                <h2 id={day.id + "-naslov"}>
                  <time dateTime={day.date}>{timelineDate(day.date)}</time>
                </h2>
                {byDate[day.date].map((s, i, reports) => {
                  const hour = hourHeading(reports, i);
                  return (
                    <Fragment key={s.id}>
                      {hour && (
                        <h3 className="timeline-hour">
                          {s.reportedAt || s.estimatedEventTime ? (
                            <span>{hour}</span>
                          ) : (
                            hour
                          )}
                        </h3>
                      )}
                      {!filtering && s.id === firstNew?.id && (
                        <div className="news-divider">
                          Ново од последње посете
                        </div>
                      )}
                      <NewsStory
                        story={s}
                        all={all}
                        minutes={age(s, now)}
                        read={read.values.includes(s.id)}
                        saved={bookmarks.values.includes(s.id)}
                        fresh={isNew(s)}
                        save={() => bookmarks.toggle(s.id)}
                        opened={() => {
                          if (!read.values.includes(s.id)) read.toggle(s.id);
                        }}
                      />
                    </Fragment>
                  );
                })}
              </section>
            ))}
          </section>
        ))}
        {!filtering && (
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
    </>
  );
}
