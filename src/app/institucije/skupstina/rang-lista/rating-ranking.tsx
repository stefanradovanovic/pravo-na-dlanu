"use client";

import { votingHoursLabel } from "../use-voting-hours";
import { useAssemblySnapshot } from "../use-assembly-snapshot";
import { MoveHorizontal } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { assemblyVotingWeek } from "@/lib/assembly-voting-week";

import { pausedRanking, ratingNumber } from "../rating-client";
import {
  rankDeputies,
  warningPointPenaltyLabel,
  type RankingMember,
} from "../deputy-ranking";
import { useVotingWeek } from "../use-voting-week";
import "./rating-ranking.css";

const averageRatingFormat = new Intl.NumberFormat("sr-Cyrl-RS", {
  maximumFractionDigits: 1,
});
const weekDate = new Intl.DateTimeFormat("sr-Cyrl-RS", {
  timeZone: "Europe/Belgrade",
  dateStyle: "medium",
});

type RankingProps = {
  term: number;
  members: RankingMember[];
  renderName?: (memberId: string, name: string) => ReactNode;
};

function RankingTable({
  ranked,
  renderName,
}: {
  ranked: ReturnType<typeof rankDeputies>;
  renderName: NonNullable<RankingProps["renderName"]>;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const scrollHintId = useId();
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
      {overflow.horizontal && (
        <p id={scrollHintId} className="assembly-ranking-scroll-hint">
          <MoveHorizontal aria-hidden="true" className="size-4 shrink-0" />
          Померите табелу водоравно.
        </p>
      )}
      <div
        aria-describedby={overflow.horizontal ? scrollHintId : undefined}
        aria-label="Табела ранг-листе"
        className="assembly-ranking-scroll"
        ref={scrollRef}
        role="region"
        tabIndex={overflow.horizontal || overflow.vertical ? 0 : undefined}
      >
        <table
          aria-label="Ранг-листа по нето поенима"
          className="assembly-ranking"
          ref={tableRef}
        >
          <thead>
            <tr>
              <th scope="col">Место</th>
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
              <th scope="col" className="whitespace-nowrap">
                Бр. гласова
              </th>
            </tr>
          </thead>
          <tbody>
            {ranked.map(
              ({ memberId, name, count, sum, place, warnings, netPoints }) => (
                <tr key={memberId}>
                  <td>{place === null ? "—" : ratingNumber.format(place)}</td>
                  <th scope="row">{renderName(memberId, name)}</th>
                  <td>
                    <strong>
                      {place === null ? "—" : ratingNumber.format(netPoints)}
                    </strong>
                  </td>
                  <td>{ratingNumber.format(sum)}</td>
                  <td>{ratingNumber.format(warnings)}</td>
                  <td>
                    {count > 0 ? averageRatingFormat.format(sum / count) : "—"}
                  </td>
                  <td>{ratingNumber.format(count)}</td>
                </tr>
              ),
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

function RankingContent({ term, members, renderName }: RankingProps) {
  const currentWeek = useVotingWeek();
  const [period, setPeriod] = useState("current");
  const labelId = useId();
  const current = useAssemblySnapshot(term, currentWeek);
  const firstVotingWeek = current.data?.firstWeek;
  const options = useMemo(() => {
    const choices = [{ value: "current", label: "Текућа недеља" }];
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

  const historical = period !== "current";
  const archive = useAssemblySnapshot(
    term,
    historical ? Number(period) : undefined,
    true,
  );
  const selected = historical ? archive : current;
  const archivedTotals = archive.data?.totals;
  const totals = selected.data?.totals;
  const ranked =
    totals &&
    rankDeputies(
      historical && archivedTotals
        ? archivedTotals.map(({ memberId, memberName }) => ({
            id: memberId,
            name: memberName ?? `Посланик бр. ${memberId}`,
          }))
        : members,
      totals,
    );
  const currentMemberIds = useMemo(
    () => new Set(members.map(({ id }) => id)),
    [members],
  );

  return (
    <div className="assembly-ranking-content">
      {options.length > 1 && (
        <div className="mb-4 grid w-fit max-w-full shrink-0 gap-1">
          <span id={labelId} className="text-sm font-medium">
            Период гласања
          </span>
          <Select
            items={options}
            value={period}
            onValueChange={(value) => {
              if (value !== null) setPeriod(value);
            }}
          >
            <SelectTrigger aria-labelledby={labelId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {options.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <p className="mb-2 text-sm text-muted-foreground">
        Свака опомена одузима {warningPointPenaltyLabel}.
      </p>
      {!historical && current.data && (
        <p className="mb-2 text-sm text-muted-foreground">
          Последње ажурирање:{" "}
          {new Intl.DateTimeFormat("sr-Cyrl-RS", {
            timeZone: "Europe/Belgrade",
            dateStyle: "short",
            timeStyle: "short",
          }).format(current.data.updatedAt)}
          . {votingHoursLabel} Резултати се током гласања ажурирају на сваких{" "}
          {current.data.intervalMinutes} минута.
        </p>
      )}
      {selected.failed && (
        <p role="status">
          {selected.data
            ? "Приказани су последњи доступни резултати."
            : "Резултати тренутно нису доступни. Покушаћемо поново."}
        </p>
      )}
      {ranked === undefined && selected.failed ? null : ranked === undefined ? (
        <p role="status">Учитавање…</p>
      ) : ranked.length === 0 ? (
        <p role="status">
          {historical
            ? "У овом периоду нема гласова ни опомена."
            : "Нема посланика за приказ."}
        </p>
      ) : (
        <RankingTable
          key={period}
          ranked={ranked}
          renderName={(memberId, name) => {
            if (!currentMemberIds.has(memberId)) return name;
            return (renderName ?? memberLink)(memberId, name);
          }}
        />
      )}
    </div>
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
        <p className="mb-2 text-sm text-muted-foreground">
          Архива гласања · {weekDate.formatRange(weekStart, archivedAt)} · Свака
          опомена одузима {warningPointPenaltyLabel}.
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
  if (pausedRanking) return <p role="status">Оцене тренутно нису доступне.</p>;
  return <RankingContent {...props} />;
}
