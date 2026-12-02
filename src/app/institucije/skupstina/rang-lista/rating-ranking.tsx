"use client";

import { ConvexProvider, useQuery } from "convex/react";
import type { ReactNode } from "react";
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
  if (totals === undefined) return <p role="status">Учитавање…</p>;
  const ranked = rankDeputies(members, totals);
  if (ranked.length === 0) {
    return (
      <p role="status">
        Ранг-листа ће се приказати чим неко од посланика добије прву оцену или
        опомену.
      </p>
    );
  }

  return (
    <div
      aria-label="Табела ранг-листе"
      className="assembly-ranking-scroll"
      role="region"
      tabIndex={0}
    >
      <table
        aria-label="Ранг-листа по укупном броју поена"
        className="assembly-ranking"
      >
        <thead>
          <tr>
            <th scope="col">Место</th>
            <th scope="col">Посланик</th>
            <th scope="col" aria-sort="descending">
              Поени
            </th>
            <th scope="col" className="whitespace-nowrap">
              Бр. оцена
            </th>
            <th scope="col">Просечна оцена</th>
            <th scope="col" className="whitespace-nowrap">
              Бр. опомена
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
              <td>{ratingNumber.format(count)}</td>
              <td>
                {count > 0 ? averageRatingFormat.format(sum / count) : "—"}
              </td>
              <td>{ratingNumber.format(warnings)}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
