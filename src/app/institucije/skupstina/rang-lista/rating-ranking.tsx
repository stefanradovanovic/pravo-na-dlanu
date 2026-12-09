"use client";

import { useVotingWindow, votingNow } from "../use-voting-hours";
import { useAssemblySnapshot } from "../use-assembly-snapshot";
import { useLocalStandings, useLocalWindowStandings } from "../local-standings";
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

import { pausedRanking, ratingNumber } from "../rating-display";
import {
  rankDeputies,
  rankSessionDeputies,
  type RankingMember,
} from "../deputy-ranking";
import type { StandingsPreview } from "../standings-preview";
import { useVotingDay } from "../use-voting-week";
import { votingDay } from "@/lib/assembly-voting-week";
import { deputyCameraHref } from "@/lib/assembly-navigation";
import { RankedStandingsTable, type StandingsColumn } from "./standings-table";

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
  personal?: ReactNode;
  term: number;
  members: RankingMember[];
  renderName?: (memberId: string, name: string) => ReactNode;
  preview?: StandingsPreview;
};

export function RankingTable({
  ranked,
  ratingTime,
  renderName,
  showMedals = true,
  showVoteCount = true,
  showPortraits = false,
}: {
  ranked: ReturnType<typeof rankDeputies>;
  ratingTime: number;
  renderName?: RankingProps["renderName"];
  showMedals?: boolean;
  showVoteCount?: boolean;
  showPortraits?: boolean;
}) {
  const highestRating = Math.max(...ratingScoresAt(ratingTime));
  const rows = ranked.map((row) => ({
    ...row,
    id: row.memberId,
    portraitId: row.memberId,
  }));
  const columns: StandingsColumn<(typeof rows)[number]>[] = [
    {
      label: "Укупно",
      sort: "descending",
      cell: ({ count, warnings, netPoints }) => (
        <strong>
          {count > 0 || warnings > 0 ? ratingNumber.format(netPoints) : "—"}
        </strong>
      ),
    },
    { label: "Поени", cell: ({ sum }) => ratingNumber.format(sum) },
    { label: "Опомене", cell: ({ warnings }) => ratingNumber.format(warnings) },
    {
      label: "Просек",
      cell: ({ sum, count }) => formatAverageRating(sum, count, highestRating),
    },
  ];
  if (showVoteCount) {
    columns.push({
      label: "Бр. гласова",
      cell: ({ count }) => ratingNumber.format(count),
    });
  }

  return (
    <RankedStandingsTable<(typeof rows)[number]>
      label="Табела по нето поенима"
      nameHeading="Посланик"
      rows={rows}
      columns={columns}
      showPortraits={showPortraits}
      showMedals={showMedals}
      renderName={renderName && (({ id, name }) => renderName(id, name))}
    />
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
    <p role="timer" className="ui-dialog-description">
      Ажурирање за:{" "}
      <span className="tabular-nums">
        {refreshAt === undefined ? "—" : countdown(refreshAt - clock.local)}
      </span>
      <br />
      Крај гласања за:{" "}
      <span className="tabular-nums">{countdown(endsAt - clock.voting)}</span>
    </p>
  );
}

function PeriodRanking({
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

function RankingContent({
  term,
  members,
  renderName,
  preview,
  personal,
}: RankingProps) {
  const voting = useVotingWindow();
  const day = useVotingDay();
  const currentWeek =
    day === undefined ? undefined : assemblyVotingWeek(day).startsAt;
  const [view, setView] = useState("weekly");
  const [archiveWeek, setArchiveWeek] = useState<string>();
  const current = useAssemblySnapshot(term, preview ? undefined : currentWeek);
  const memberNames = useMemo(
    () => new Map(members.map(({ id, name }) => [id, name])),
    [members],
  );
  const previewRows =
    preview && rankSessionDeputies(preview.totals, memberNames);
  const daily = useMemo(() => {
    if (day === undefined) return;
    const data = current.data;
    if (data?.daily?.startsAt === day)
      return { ...data.daily, asOf: data.asOf ?? data.updatedAt };
    return { ...votingDay(day), totals: [] };
  }, [day, current.data]);
  const dailyTotals = useLocalWindowStandings(term, daily);
  const todayRows =
    previewRows ??
    (dailyTotals && rankSessionDeputies(dailyTotals, memberNames));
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
  const votingEndsAt =
    preview?.endsAt ?? (voting?.open ? voting.until : undefined);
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
      onValueChange={(value) => setView(value ?? "weekly")}
      className="assembly-ranking-content assembly-ranking-views"
    >
      {(preview || votingEndsAt !== undefined) && (
        <div className="assembly-ranking-heading">
          {preview && <p className="ui-dialog-description">Пробни резултати</p>}
          {votingEndsAt !== undefined && (
            <RankingCountdowns
              endsAt={votingEndsAt}
              refreshAt={preview?.refreshAt ?? current.nextRefreshAt}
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
        <TabsTrigger value="weekly">Ова недеља</TabsTrigger>
        <TabsTrigger value="today">Данас</TabsTrigger>
        {personal && <TabsTrigger value="personal">Моје оцене</TabsTrigger>}
        <TabsTrigger value="history">Архива</TabsTrigger>
      </TabsList>
      {personal && (
        <TabsContent value="personal" className="assembly-ranking-content">
          {personal}
        </TabsContent>
      )}
      <TabsContent value="today" className="assembly-ranking-content">
        <PeriodRanking
          ranked={todayRows?.length || current.data ? todayRows : undefined}
          ratingTime={preview?.endsAt ?? day ?? 0}
          failed={current.failed}
          empty="Још нема објављених резултата за данас."
          renderName={rankingName}
        />
      </TabsContent>
      <TabsContent value="weekly" className="assembly-ranking-content">
        <PeriodRanking
          ranked={previewRows ?? (totals && rankDeputies(members, totals))}
          ratingTime={preview?.endsAt ?? currentWeek ?? 0}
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
          <PeriodRanking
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
  if (props.preview) return <RankingContent {...props} />;
  if (!pausedRanking) return <RankingContent {...props} />;
  const archive = <PausedRanking {...props} />;
  if (!props.personal) return archive;
  return (
    <Tabs
      defaultValue="history"
      className="assembly-ranking-content assembly-ranking-views"
    >
      <TabsList
        aria-label="Приказ табеле"
        variant="line"
        className="assembly-ranking-tabs"
      >
        <TabsTrigger value="history">Архива</TabsTrigger>
        <TabsTrigger value="personal">Моје оцене</TabsTrigger>
      </TabsList>
      <TabsContent value="history" className="assembly-ranking-content">
        {archive}
      </TabsContent>
      <TabsContent value="personal" className="assembly-ranking-content">
        {props.personal}
      </TabsContent>
    </Tabs>
  );
}
function PausedRanking(props: RankingProps) {
  if (pausedRanking?.term === props.term) {
    const { weekStart, archivedAt, totals } = pausedRanking;
    const members = totals.map(({ memberId, memberName }) => ({
      id: memberId,
      name: memberName ?? "Посланик бр. " + memberId,
    }));
    const currentIds = new Set(props.members.map((member) => member.id));
    return (
      <div className="assembly-ranking-content">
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
  return (
    <div className="assembly-ranking-content">
      <p role="status">Оцене тренутно нису доступне.</p>
    </div>
  );
}
