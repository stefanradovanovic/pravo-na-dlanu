"use client";

import { useVotingWindow, votingNow } from "../use-voting-hours";
import { useAssemblySnapshot } from "../use-assembly-snapshot";
import { useLocalStandings } from "../local-standings";
import { Trophy } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { assemblyVotingWeek } from "@/lib/assembly-voting-week";
import { ratingScoresAt } from "../../../../../convex/ratingContract";

import { pausedRanking, ratingNumber } from "../rating-client";
import { rankDeputies, type RankingMember } from "../deputy-ranking";
import { useVotingWeek } from "../use-voting-week";
import { useWindowRanking } from "../use-window-ranking";
import { deputyCameraHref } from "../use-chamber-view";
import { RankingPortrait } from "./ranking-portrait";
import { StandingsTable } from "./standings-table";

const averageRatingFormat = new Intl.NumberFormat("sr-Cyrl-RS", {
  maximumFractionDigits: 2,
});
function formatAverageRating(
  sum: number,
  count: number,
  highestRating: number,
) {
  if (count === 0) return "—";
  const average = sum / count;
  const rounded = averageRatingFormat.format(average);
  const highestRatingLabel = averageRatingFormat.format(highestRating);
  return average < highestRating && rounded === highestRatingLabel
    ? `< ${highestRatingLabel}`
    : rounded;
}

const weekDate = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  timeZone: "Europe/Belgrade",
  dateStyle: "medium",
});

type RankingProps = {
  term: number;
  members: RankingMember[];
  heading?: ReactNode;
  renderName?: (memberId: string, name: string) => ReactNode;
};

export function RankingTable({
  ranked,
  ratingTime,
  renderName,
  markWinners = true,
  showVoteCount = true,
  showPortraits = false,
}: {
  ranked: ReturnType<typeof rankDeputies>;
  ratingTime: number;
  renderName?: RankingProps["renderName"];
  markWinners?: boolean;
  showVoteCount?: boolean;
  showPortraits?: boolean;
}) {
  const highestRating = Math.max(...ratingScoresAt(ratingTime));
  return (
    <StandingsTable label="Табела по нето поенима">
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">Место</span>
          </th>
          <th scope="col">
            <span className="sr-only">Посланик</span>
          </th>
          <th scope="col" aria-sort="descending" className="whitespace-nowrap">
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
            const nameContent = renderName ? renderName(memberId, name) : name;
            return (
              <tr
                key={memberId}
                data-ranking-winner={winner || undefined}
                data-ranking-place={
                  showPortraits && place !== null && place <= 3
                    ? place
                    : undefined
                }
              >
                <td>{place === null ? "—" : ratingNumber.format(place)}</td>
                <th scope="row">
                  {winner || showPortraits ? (
                    <span className="assembly-ranking-person">
                      {showPortraits && <RankingPortrait id={memberId} />}
                      <span>{nameContent}</span>
                      {winner && (
                        <Trophy
                          className="assembly-ranking-trophy"
                          role="img"
                          aria-label="Прво место"
                        />
                      )}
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
                <td>{formatAverageRating(sum, count, highestRating)}</td>
                {showVoteCount && <td>{ratingNumber.format(count)}</td>}
              </tr>
            );
          },
        )}
      </tbody>
    </StandingsTable>
  );
}

function memberLink(memberId: string, name: string) {
  return (
    <a className="text-link underline" href={deputyCameraHref(memberId)}>
      {name}
    </a>
  );
}

function countdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, "0");
  if (minutes < 60) return `${minutes}:${remainder}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${remainder}`;
}

function RankingCountdowns({
  refreshAt,
  endsAt,
  refresh,
}: {
  refreshAt?: number;
  endsAt: number;
  refresh?: () => void;
}) {
  const [clock, setClock] = useState(() => ({
    local: Date.now(),
    voting: votingNow(),
  }));
  useEffect(() => {
    function tick() {
      const local = Date.now();
      setClock({ local, voting: votingNow() });
      if (refreshAt !== undefined && local >= refreshAt) refresh?.();
    }
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [refreshAt, refresh]);
  return (
    <p
      role="timer"
      className="assembly-ranking-countdowns ui-dialog-description"
    >
      Ажурирање за:{" "}
      <span className="tabular-nums">
        {refreshAt === undefined ? "—" : countdown(refreshAt - clock.local)}
      </span>
      {" · "}
      Крај гласања за:{" "}
      <span className="tabular-nums">{countdown(endsAt - clock.voting)}</span>
    </p>
  );
}

function WeeklyRanking({
  ranked,
  ratingTime,
  failed,
  empty,
  renderName,
}: {
  ranked?: ReturnType<typeof rankDeputies>;
  ratingTime: number;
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
  return (
    <RankingTable
      ranked={ranked}
      renderName={renderName}
      ratingTime={ratingTime}
      showPortraits
    />
  );
}

function RankingContent({ term, members, heading, renderName }: RankingProps) {
  const voting = useVotingWindow();
  const currentWeek = useVotingWeek();
  const [selectedView, setSelectedView] = useState<string | null>(null);
  const view = selectedView ?? (voting?.open ? "window" : "weekly");
  const [archiveWeek, setArchiveWeek] = useState<string>();
  const current = useAssemblySnapshot(term, currentWeek);
  const memberNames = useMemo(
    () => new Map(members.map(({ id, name }) => [id, name])),
    [members],
  );
  const session = useWindowRanking(term, memberNames, current, voting);
  const sessionDetails = session.message && (
    <p role="status">{session.message}</p>
  );
  const sessionPeriod = session.period;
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
  const votingEndsAt = voting?.open ? voting.until : undefined;
  const archive = useAssemblySnapshot(
    term,
    view === "history" && selectedWeek ? Number(selectedWeek) : undefined,
    true,
  );
  const archivedTotals = archive.data?.totals;
  const { totals } = useLocalStandings(current.data);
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
      {(heading || votingEndsAt !== undefined) && (
        <div className="assembly-ranking-heading">
          {heading}
          {votingEndsAt !== undefined && (
            <RankingCountdowns
              endsAt={votingEndsAt}
              refreshAt={current.nextRefreshAt}
              refresh={current.refreshIfDue}
            />
          )}
        </div>
      )}
      <TabsList
        aria-label="Приказ табеле"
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
        {session.ranked ? (
          <RankingTable
            ranked={session.ranked}
            ratingTime={sessionPeriod?.startsAt ?? currentWeek ?? 0}
            renderName={rankingName}
            markWinners={session.final}
            showPortraits
          />
        ) : (
          sessionDetails
        )}
      </TabsContent>
      <TabsContent value="weekly" className="assembly-ranking-content">
        <WeeklyRanking
          ranked={totals && rankDeputies(members, totals)}
          ratingTime={currentWeek ?? 0}
          failed={current.failed}
          empty="Нема посланика за приказ."
          renderName={rankingName}
        />
      </TabsContent>
      <TabsContent value="history" className="assembly-ranking-content">
        {selectedWeek && (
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
        {selectedWeek ? (
          <WeeklyRanking
            key={selectedWeek}
            ratingTime={Number(selectedWeek)}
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
          ratingTime={weekStart}
          showPortraits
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
