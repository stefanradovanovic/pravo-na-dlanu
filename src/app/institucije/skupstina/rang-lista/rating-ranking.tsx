"use client";

import { ConvexProvider, useQuery } from "convex/react";
import { MoveHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api } from "../../../../../convex/_generated/api";
import { ratingClient, ratingNumber } from "../rating-client";
import { rankDeputies, type RankingMember } from "../deputy-ranking";
import "./rating-ranking.css";

const averageRatingFormat = new Intl.NumberFormat("sr-Cyrl-RS", {
  maximumFractionDigits: 1,
});

type RankingProps = {
  term: number;
  members: RankingMember[];
  renderName?: (memberId: string, name: string) => ReactNode;
};

function RankingTable({ term, members, renderName }: RankingProps) {
  const totals = useQuery(api.ratings.ranking, { term });
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const scrollHintId = useId();
  const [canScroll, setCanScroll] = useState(false);
  const hasTable = totals !== undefined && members.length > 0;

  useEffect(() => {
    const scroller = scrollRef.current;
    const table = tableRef.current;
    if (!hasTable || !scroller || !table) return;
    const observer = new ResizeObserver(() => {
      setCanScroll(scroller.scrollWidth > scroller.clientWidth);
    });
    observer.observe(scroller);
    observer.observe(table);
    return () => observer.disconnect();
  }, [hasTable]);

  if (totals === undefined) return <p role="status">Учитавање…</p>;
  const ranked = rankDeputies(members, totals);
  if (ranked.length === 0) {
    return <p role="status">Нема посланика за приказ.</p>;
  }

  return (
    <div className="assembly-ranking-wrap">
      {canScroll && (
        <p id={scrollHintId} className="assembly-ranking-scroll-hint">
          <MoveHorizontal aria-hidden="true" className="size-4 shrink-0" />
          Померите табелу водоравно.
        </p>
      )}
      <div
        aria-describedby={canScroll ? scrollHintId : undefined}
        aria-label="Табела ранг-листе"
        className="assembly-ranking-scroll"
        ref={scrollRef}
        role="region"
        tabIndex={canScroll ? 0 : undefined}
      >
        <table
          aria-label="Ранг-листа по укупном броју поена"
          className="assembly-ranking"
          ref={tableRef}
        >
          <thead>
            <tr>
              <th scope="col">Место</th>
              <th scope="col">Посланик</th>
              <th scope="col" aria-sort="descending">
                Поени
              </th>
              <th scope="col">Опомене</th>
              <th scope="col">Просек</th>
              <th scope="col" className="whitespace-nowrap">
                Бр. гласова
              </th>
            </tr>
          </thead>
          <tbody>
            {ranked.map(({ memberId, name, count, sum, place, warnings }) => (
              <tr key={memberId}>
                <td>{place === null ? "—" : ratingNumber.format(place)}</td>
                <th scope="row">
                  {renderName ? (
                    renderName(memberId, name)
                  ) : (
                    <a
                      className="text-link"
                      href={`/institucije/skupstina#poslanik-${memberId}`}
                    >
                      {name}
                    </a>
                  )}
                </th>
                <td>
                  <strong>{ratingNumber.format(sum)}</strong>
                </td>
                <td>{ratingNumber.format(warnings)}</td>
                <td>
                  {count > 0 ? averageRatingFormat.format(sum / count) : "—"}
                </td>
                <td>{ratingNumber.format(count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RatingRanking(props: RankingProps) {
  if (!ratingClient) return <p role="status">Оцене тренутно нису доступне.</p>;
  return (
    <ConvexProvider client={ratingClient}>
      <RankingTable {...props} />
    </ConvexProvider>
  );
}
