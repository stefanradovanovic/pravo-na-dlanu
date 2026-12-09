"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ratingNumber } from "../rating-display";
import { RankingPortrait } from "./ranking-portrait";
import "./rating-ranking.css";

function StandingsTable({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [overflow, setOverflow] = useState({
    horizontal: false,
    vertical: false,
    scrollbarWidth: 0,
  });

  useEffect(() => {
    const scroller = scrollRef.current;
    const table = tableRef.current;
    if (!scroller || !table) return;
    const observer = new ResizeObserver(() => {
      setOverflow({
        horizontal: scroller.scrollWidth > scroller.clientWidth,
        vertical: scroller.scrollHeight > scroller.clientHeight,
        scrollbarWidth: scroller.offsetWidth - scroller.clientWidth,
      });
    });
    observer.observe(scroller);
    observer.observe(table);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="assembly-ranking-wrap">
      <div
        aria-label="Табела резултата"
        className="assembly-ranking-scroll"
        ref={scrollRef}
        role="region"
        style={
          {
            "--ranking-scrollbar-width": `${overflow.scrollbarWidth}px`,
          } as CSSProperties
        }
        tabIndex={overflow.horizontal || overflow.vertical ? 0 : undefined}
      >
        <table aria-label={label} className="assembly-ranking" ref={tableRef}>
          {children}
        </table>
      </div>
    </div>
  );
}

type RankedRow = {
  id: string;
  name: string;
  place: number | null;
  portraitId?: string | null;
  portraitUrl?: string;
};

const medalLabels = ["Прво место", "Друго место", "Треће место"];

export type StandingsColumn<Row> = {
  label: string;
  sort?: "descending";
  cell: (row: Row) => ReactNode;
};

export function RankedStandingsTable<Row extends RankedRow>({
  label,
  nameHeading,
  rows,
  columns,
  renderName,
  renderPerson,
  showRank = true,
  showPortraits = false,
  showMedals = false,
  emptyMessage,
  busy,
}: {
  label: string;
  nameHeading: string;
  rows: readonly Row[];
  columns: readonly StandingsColumn<Row>[];
  renderName?: (row: Row) => ReactNode;
  renderPerson?: (row: Row, content: ReactNode) => ReactNode;
  showRank?: boolean;
  showPortraits?: boolean;
  showMedals?: boolean;
  emptyMessage?: string;
  busy?: boolean;
}) {
  return (
    <StandingsTable label={label}>
      <thead>
        <tr>
          {showRank && (
            <th scope="col" className="assembly-ranking-place">
              Ранг
            </th>
          )}
          <th scope="col">{nameHeading}</th>
          {columns.map(({ label, sort }) => (
            <th
              key={label}
              scope="col"
              aria-sort={sort}
              className="assembly-ranking-score"
            >
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody aria-busy={busy}>
        {rows.map((row) => {
          const medalLabel =
            showMedals && row.place !== null
              ? medalLabels[row.place - 1]
              : undefined;
          const medal = medalLabel && (
            <span
              className="assembly-ranking-medal"
              data-place={row.place}
              role="img"
              aria-label={medalLabel}
            />
          );
          const person = (
            <>
              {showPortraits && (
                <span className="assembly-ranking-avatar">
                  <RankingPortrait
                    id={row.portraitId}
                    portraitUrl={row.portraitUrl}
                  />
                  {medal}
                </span>
              )}
              <span className="assembly-ranking-name" title={row.name}>
                {renderName ? renderName(row) : row.name}
              </span>
              {!showPortraits && medal}
            </>
          );
          return (
            <tr
              key={row.id}
              data-ranking-winner={(showMedals && row.place === 1) || undefined}
              data-ranking-place={
                showPortraits && row.place !== null && row.place <= 3
                  ? row.place
                  : undefined
              }
            >
              {showRank && (
                <td className="assembly-ranking-place">
                  {row.place === null ? "—" : ratingNumber.format(row.place)}
                </td>
              )}
              <th scope="row">
                {renderPerson ? (
                  renderPerson(row, person)
                ) : (
                  <span className="assembly-ranking-person">{person}</span>
                )}
              </th>
              {columns.map(({ label, cell }) => (
                <td key={label} className="assembly-ranking-score">
                  {cell(row)}
                </td>
              ))}
            </tr>
          );
        })}
        {!rows.length && emptyMessage && (
          <tr>
            <td colSpan={(showRank ? 2 : 1) + columns.length}>
              {emptyMessage}
            </td>
          </tr>
        )}
      </tbody>
    </StandingsTable>
  );
}

export function RoomStandingsTable<Row extends RankedRow & { votes: number }>({
  rows,
  renderPerson,
  emptyMessage = "Још нема гласова.",
}: {
  rows: readonly Row[];
  renderPerson?: (row: Row, content: ReactNode) => ReactNode;
  emptyMessage?: string;
}) {
  return (
    <RankedStandingsTable
      label="Табела по гласовима"
      nameHeading="Учесник"
      rows={rows}
      columns={[
        {
          label: "Гласови",
          sort: "descending",
          cell: ({ votes }) => ratingNumber.format(votes),
        },
      ]}
      showPortraits
      showMedals
      renderPerson={renderPerson}
      emptyMessage={emptyMessage}
    />
  );
}
