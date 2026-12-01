"use client";

import { ConvexProvider, useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "../../../../../convex/_generated/api";
import { ratingClient, ratingNumber } from "../rating-client";
import { rankDeputies, type RankingMember } from "../deputy-ranking";
import "./rating-ranking.css";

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
        Ранг-листа ће се приказати чим неко од посланика добије прву оцену.
      </p>
    );
  }

  return (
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
          <th scope="col">Број оцена</th>
        </tr>
      </thead>
      <tbody>
        {ranked.map(({ memberId, name, count, sum, place }) => (
          <tr key={memberId}>
            <td>{ratingNumber.format(place)}</td>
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
          </tr>
        ))}
      </tbody>
    </table>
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
