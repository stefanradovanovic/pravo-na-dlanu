"use client";

import { useVotingWindow, votingNow } from "../use-voting-hours";
import { useAssemblySnapshot } from "../use-assembly-snapshot";
import { useLocalStandings, useLocalWindowStandings } from "../local-standings";
import { Trophy } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  AssemblySnapshot,
  LastWindowSnapshot,
} from "@/lib/assembly-snapshot";
import { windows } from "@/lib/live-voting";
import { assemblyVotingWeek } from "@/lib/assembly-voting-week";
import { ratingScores } from "../../../../../convex/ratingContract";

import { pausedRanking, ratingNumber } from "../rating-client";
import {
  rankDeputies,
  rankSessionDeputies,
  type RankingMember,
} from "../deputy-ranking";
import { useVotingWeek } from "../use-voting-week";
import "./rating-ranking.css";

const averageRatingFormat = new Intl.NumberFormat("sr-Cyrl-RS", {
  maximumFractionDigits: 2,
});
const highestRating = Math.max(...ratingScores);
const highestRatingLabel = averageRatingFormat.format(highestRating);

function formatAverageRating(sum: number, count: number) {
  if (count === 0) return "—";
  const average = sum / count;
  const rounded = averageRatingFormat.format(average);
  return average < highestRating && rounded === highestRatingLabel
    ? `< ${highestRatingLabel}`
    : rounded;
}

const weekDate = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  timeZone: "Europe/Belgrade",
  dateStyle: "medium",
});
const localTime = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  timeZone: "Europe/Belgrade",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const updateTime = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  timeZone: "Europe/Belgrade",
  dateStyle: "short",
  timeStyle: "short",
});

type RankingProps = {
  term: number;
  members: RankingMember[];
  heading?: ReactNode;
  renderName?: (memberId: string, name: string) => ReactNode;
};

export function RankingTable({
  ranked,
  renderName,
  markWinners = true,
  showVoteCount = true,
  details,
}: {
  ranked: ReturnType<typeof rankDeputies>;
  renderName?: RankingProps["renderName"];
  markWinners?: boolean;
  showVoteCount?: boolean;
  details?: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [overflow, setOverflow] = useState({
    horizontal: false,
    vertical: false,
  });

  useEffect(() => {
    const scroller = scrollRef.current;
    const table = tableRef.current;
    if (!scroller || !table) return;
    const observer = new ResizeObserver(() => {
      setOverflow({
        horizontal: scroller.scrollWidth > scroller.clientWidth,
        vertical: scroller.scrollHeight > scroller.clientHeight,
      });
    });
    observer.observe(scroller);
    observer.observe(table);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="assembly-ranking-wrap">
      <div
        aria-label="Табела ранг-листе"
        className="assembly-ranking-scroll"
        ref={scrollRef}
        role="region"
        tabIndex={overflow.horizontal || overflow.vertical ? 0 : undefined}
      >
        {details}
        <table
          aria-label="Ранг-листа по нето поенима"
          className="assembly-ranking"
          ref={tableRef}
        >
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Место</span>
              </th>
              <th scope="col">Посланик</th>
              <th
                scope="col"
                aria-sort="descending"
                className="whitespace-nowrap"
              >
                Нето поени
              </th>
              <th scope="col">Поени</th>
              <th scope="col">Опомене</th>
              <th scope="col">Просек</th>
              {showVoteCount && (
                <th scope="col" className="whitespace-nowrap">
                  Бр. гласова
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {ranked.map(
              ({ memberId, name, count, sum, place, warnings, netPoints }) => {
                const winner = markWinners && place === 1;
                const nameContent = renderName
                  ? renderName(memberId, name)
                  : name;
                return (
                  <tr key={memberId} data-ranking-winner={winner || undefined}>
                    <td>{place === null ? "—" : ratingNumber.format(place)}</td>
                    <th scope="row">
                      {winner ? (
                        <span className="assembly-ranking-winner-name">
                          <span>{nameContent}</span>
                          <Trophy
                            className="assembly-ranking-trophy"
                            role="img"
                            aria-label="Прво место"
                          />
                        </span>
                      ) : (
                        nameContent
                      )}
                    </th>
                    <td>
                      <strong>
                        {count > 0 || warnings > 0
                          ? ratingNumber.format(netPoints)
                          : "—"}
                      </strong>
                    </td>
                    <td>{ratingNumber.format(sum)}</td>
                    <td>{ratingNumber.format(warnings)}</td>
                    <td>{formatAverageRating(sum, count)}</td>
                    {showVoteCount && <td>{ratingNumber.format(count)}</td>}
                  </tr>
                );
              },
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function memberLink(memberId: string, name: string) {
  return (
    <a
      className="text-link"
      href={`/institucije/skupstina#poslanik-${memberId}`}
    >
      {name}
    </a>
  );
}

function RefreshCountdown({ at }: { at?: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (at === undefined) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= at) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [at]);
  if (at === undefined) return null;
  const seconds = Math.max(0, Math.ceil((at - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  const remaining = `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <p role="timer">
      {seconds ? (
        <>
          Следеће освежавање за{" "}
          <span className="tabular-nums">{remaining}</span>.
        </>
      ) : (
        "Освежавање резултата…"
      )}
    </p>
  );
}

function resolveWindowRanking(
  snapshot: AssemblySnapshot | undefined,
  lastWindow: LastWindowSnapshot | undefined,
  voting: ReturnType<typeof useVotingWindow>,
) {
  const windowSnapshot = snapshot?.votingWindow ? snapshot : lastWindow;
  const schedule = voting?.schedule;
  const now = votingNow();
  const latest = schedule?.on
    ? windows(schedule, schedule.on).findLast(({ start }) => start <= now)
    : undefined;
  const published = windowSnapshot?.votingWindow;
  const windowId = schedule?.windowId;
  const sameWindow =
    windowId === undefined ||
    published?.windowId === undefined ||
    windowId === published.windowId;
  const matchesWindow =
    published && (!latest || (sameWindow && published.endsAt > latest.start));
  const previousEnd =
    published && published.endsAt <= now ? published.endsAt : 0;
  const period = matchesWindow
    ? {
        ...published,
        endsAt: Math.max(published.endsAt, latest?.end ?? published.endsAt),
        asOf: windowSnapshot?.asOf ?? windowSnapshot?.updatedAt,
      }
    : latest && {
        startsAt: Math.max(latest.start, previousEnd),
        endsAt: latest.end,
        totals: [],
        windowId,
      };
  const final = Boolean(
    matchesWindow &&
    windowSnapshot &&
    !voting?.open &&
    published.endsAt <= now &&
    (windowSnapshot.asOf ?? windowSnapshot.updatedAt) >= published.endsAt,
  );
  return {
    period,
    updatedAt: matchesWindow ? windowSnapshot?.updatedAt : undefined,
    final,
  };
}

function WindowRanking({
  term,
  memberNames,
  session,
  hasSnapshot,
  unavailable,
  renderName,
}: {
  term: number;
  memberNames: ReadonlyMap<string, string>;
  session: ReturnType<typeof resolveWindowRanking>;
  hasSnapshot: boolean;
  unavailable?: boolean;
  renderName: NonNullable<RankingProps["renderName"]>;
}) {
  const { period, updatedAt, final } = session;
  const matchesWindow = updatedAt !== undefined;
  const totals = useLocalWindowStandings(term, period);
  const ranked = totals?.length
    ? rankSessionDeputies(totals, memberNames)
    : undefined;
  let message: string | undefined;
  if (period && !matchesWindow) {
    message = ranked
      ? "Приказани су ваши гласови и опомене до прве објаве резултата."
      : "Резултати овог термина још нису објављени.";
  } else if (!ranked) {
    message = matchesWindow
      ? "У овом термину нема гласова ни опомена."
      : unavailable
        ? "Резултати термина тренутно нису доступни."
        : hasSnapshot
          ? "Још нема објављених резултата по термину."
          : "Учитавање…";
  }
  const details = message && <p role="status">{message}</p>;
  return ranked ? (
    <RankingTable
      ranked={ranked}
      renderName={renderName}
      markWinners={final}
      details={details}
    />
  ) : (
    details
  );
}

function WeeklyRanking({
  ranked,
  failed,
  empty,
  renderName,
}: {
  ranked?: ReturnType<typeof rankDeputies>;
  failed?: boolean;
  empty: string;
  renderName: NonNullable<RankingProps["renderName"]>;
}) {
  if (ranked === undefined) {
    return (
      <p role="status">
        {failed
          ? "Резултати тренутно нису доступни. Покушаћемо поново."
          : "Учитавање…"}
      </p>
    );
  }
  if (!ranked.length) return <p role="status">{empty}</p>;
  return <RankingTable ranked={ranked} renderName={renderName} />;
}

function RankingContent({ term, members, heading, renderName }: RankingProps) {
  const voting = useVotingWindow();
  const currentWeek = useVotingWeek();
  const [selectedView, setSelectedView] = useState<string | null>(null);
  const view = selectedView ?? (voting?.open ? "window" : "weekly");
  const [archiveWeek, setArchiveWeek] = useState<string>();
  const current = useAssemblySnapshot(term, currentWeek);
  const session = resolveWindowRanking(
    current.data,
    current.lastWindow,
    voting,
  );
  const sessionPeriod = session.period;
  const weeklyStatus =
    voting?.open && current.data ? voting.message : undefined;
  const nextRefreshAt = voting?.open ? current.nextRefreshAt : undefined;
  const sessionUpdatedAt = voting?.open ? session.updatedAt : undefined;
  const weeklyUpdatedAt = voting?.open ? current.data?.updatedAt : undefined;
  const updatedAt = view === "window" ? sessionUpdatedAt : weeklyUpdatedAt;
  const updateTimeForLayout = updatedAt ?? sessionUpdatedAt ?? weeklyUpdatedAt;
  const firstVotingWeek =
    current.data?.firstWeek ?? current.lastWindow?.firstWeek;
  const options = useMemo(() => {
    const choices: { value: string; label: string }[] = [];
    if (currentWeek !== undefined && firstVotingWeek != null) {
      let end = currentWeek;
      while (end > firstVotingWeek) {
        const { startsAt } = assemblyVotingWeek(end - 1);
        choices.push({
          value: String(startsAt),
          label: weekDate.formatRange(startsAt, end - 1),
        });
        end = startsAt;
      }
    }
    return choices;
  }, [firstVotingWeek, currentWeek]);

  const selectedWeek = archiveWeek ?? options[0]?.value;
  const hasPeriodRow = Boolean(sessionPeriod || weeklyStatus || selectedWeek);
  const hasHeadingDetails =
    hasPeriodRow ||
    updateTimeForLayout !== undefined ||
    nextRefreshAt !== undefined;
  const archive = useAssemblySnapshot(
    term,
    view === "history" && selectedWeek ? Number(selectedWeek) : undefined,
    true,
  );
  const archivedTotals = archive.data?.totals;
  const { totals } = useLocalStandings(current.data);
  const memberNames = useMemo(
    () => new Map(members.map(({ id, name }) => [id, name])),
    [members],
  );
  const rankingName = (memberId: string, name: string) =>
    memberNames.has(memberId)
      ? (renderName ?? memberLink)(memberId, name)
      : name;

  return (
    <Tabs
      value={view}
      onValueChange={setSelectedView}
      className="assembly-ranking-content assembly-ranking-views"
    >
      {(heading || hasHeadingDetails) && (
        <div className="assembly-ranking-heading">
          {heading}
          {hasHeadingDetails && (
            <div className="assembly-ranking-meta text-sm text-muted-foreground">
              {hasPeriodRow && (
                <div className="assembly-ranking-period">
                  {sessionPeriod && (
                    <p inert={view !== "window"}>
                      {voting?.open ? "Текући термин" : "Термин"} ·{" "}
                      {weekDate.format(sessionPeriod.startsAt)} ·{" "}
                      {localTime.format(sessionPeriod.startsAt)}–
                      {localTime.format(sessionPeriod.endsAt)}
                    </p>
                  )}
                  {weeklyStatus && (
                    <p inert={view !== "weekly"}>{weeklyStatus}</p>
                  )}
                  {view === "history" && selectedWeek && (
                    <Select
                      items={options}
                      value={selectedWeek}
                      onValueChange={(value) => {
                        if (value !== null) setArchiveWeek(value);
                      }}
                    >
                      <SelectTrigger
                        aria-label="Недеља гласања"
                        className="assembly-ranking-archive-picker"
                      >
                        <SelectValue className="min-w-0 truncate" />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        {options.map(({ value, label }) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              )}
              {updateTimeForLayout !== undefined && (
                <p inert={view === "history" || updatedAt === undefined}>
                  Ажурирано: {updateTime.format(updateTimeForLayout)}.
                </p>
              )}
              {nextRefreshAt !== undefined && (
                <div inert={view === "history"}>
                  <RefreshCountdown key={nextRefreshAt} at={nextRefreshAt} />
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <TabsList
        aria-label="Приказ ранг-листе"
        variant="line"
        className="assembly-ranking-tabs"
      >
        <TabsTrigger value="window">
          {voting?.open ? "Тренутно" : "Последња сесија"}
        </TabsTrigger>
        <TabsTrigger value="weekly">Ова недеља</TabsTrigger>
        <TabsTrigger value="history">Архива</TabsTrigger>
      </TabsList>
      <TabsContent value="window" className="assembly-ranking-content">
        <WindowRanking
          term={term}
          memberNames={memberNames}
          session={session}
          hasSnapshot={Boolean(current.data)}
          unavailable={current.failed}
          renderName={rankingName}
        />
      </TabsContent>
      <TabsContent value="weekly" className="assembly-ranking-content">
        <WeeklyRanking
          ranked={totals && rankDeputies(members, totals)}
          failed={current.failed}
          empty="Нема посланика за приказ."
          renderName={rankingName}
        />
      </TabsContent>
      <TabsContent value="history" className="assembly-ranking-content">
        {selectedWeek ? (
          <WeeklyRanking
            key={selectedWeek}
            ranked={
              archivedTotals &&
              rankDeputies(
                archivedTotals.map(({ memberId, memberName }) => ({
                  id: memberId,
                  name: memberName ?? `Посланик бр. ${memberId}`,
                })),
                archivedTotals,
              )
            }
            failed={archive.failed}
            empty="У овом периоду нема гласова ни опомена."
            renderName={rankingName}
          />
        ) : (
          <p role="status">
            {current.data || current.lastWindow
              ? "Још нема завршених недеља у архиви."
              : current.failed
                ? "Архива тренутно није доступна."
                : "Учитавање…"}
          </p>
        )}
      </TabsContent>
    </Tabs>
  );
}

export function RatingRanking(props: RankingProps) {
  if (pausedRanking?.term === props.term) {
    const { weekStart, archivedAt, totals } = pausedRanking;
    const members = totals.map(({ memberId, memberName }) => ({
      id: memberId,
      name: memberName ?? "Посланик бр. " + memberId,
    }));
    const currentIds = new Set(props.members.map((member) => member.id));
    return (
      <div className="assembly-ranking-content">
        {props.heading}
        <p className="text-sm text-muted-foreground">
          Архива гласања · {weekDate.formatRange(weekStart, archivedAt)}
        </p>
        <RankingTable
          ranked={rankDeputies(members, totals)}
          renderName={(id, name) =>
            currentIds.has(id)
              ? (props.renderName ?? memberLink)(id, name)
              : name
          }
        />
      </div>
    );
  }
  if (pausedRanking)
    return (
      <div className="assembly-ranking-content">
        {props.heading}
        <p role="status">Оцене тренутно нису доступне.</p>
      </div>
    );
  return <RankingContent {...props} />;
}
