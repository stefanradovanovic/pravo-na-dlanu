import { SourceLink } from "@/components/source-link";
import { memo } from "react";
import { ChevronDown } from "lucide-react";
import { turnout, voteShare } from "@/lib/elections";
import {
  electionLevels,
  voteShareLabels,
  type Election,
  type ElectionBallot,
  type ElectionSource,
} from "@/lib/elections-types";

export const formatNumber = new Intl.NumberFormat("sr-Cyrl", {
  maximumFractionDigits: 2,
}).format;

function percent(value: number) {
  return `${formatNumber(value)}%`;
}

export function PortraitImage({
  src,
  width,
  loading = "lazy",
}: {
  src: string;
  width: number;
  loading?: "lazy" | "eager";
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- The archive ships pre-sized local WebP portraits in its static export.
    <img
      src={src}
      alt=""
      width={width}
      height={(width * 5) / 4}
      loading={loading}
      decoding="async"
    />
  );
}

export function ElectionSources({ sources }: { sources: ElectionSource[] }) {
  return (
    <ul className="elections-sources">
      {sources.map(({ title, href }) => (
        <li key={href}>
          <SourceLink href={href}>{title}</SourceLink>
        </li>
      ))}
    </ul>
  );
}

export function ElectionTurnout({ election }: { election: ElectionBallot }) {
  const value = turnout(election);
  if (value === undefined) return null;
  return (
    <p className="elections-turnout">
      Излазност <strong>{percent(value)}</strong>
      {election.participation?.label && ` · ${election.participation.label}`}
    </p>
  );
}

function Participation({ election }: { election: ElectionBallot }) {
  const counts = election.participation;
  if (!counts) return null;
  const metrics = [
    ["Уписани бирачи", counts.registered],
    ["Приступили гласању", counts.attended],
    ["Дати гласови", counts.ballotsCast],
    ["Важећи гласови", counts.validBallots],
  ] as const;
  const available = metrics.flatMap(([label, value]) =>
    value === undefined ? [] : [{ label, value }],
  );
  if (!available.length) return null;
  return (
    <dl
      className="elections-counts"
      aria-label={counts.label ?? "Подаци о гласању"}
    >
      {available.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{formatNumber(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function ResultPlot({
  label,
  rows,
}: {
  label: string;
  rows: { name: string; value: number }[];
}) {
  return (
    <figure className="elections-plot">
      <figcaption>{label}</figcaption>
      <ul>
        {rows.map(({ name, value }) => (
          <li key={name}>
            <span>{name}</span>
            <strong>{percent(value)}</strong>
            <span className="elections-bar" aria-hidden="true">
              <span style={{ width: `${value}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function Composition({ election }: { election: Election }) {
  const composition = election.composition;
  if (!composition) return null;
  return (
    <table className="elections-results">
      <caption>{composition.label}</caption>
      <thead>
        <tr>
          <th scope="col">Састав</th>
          <th scope="col">Број</th>
          <th scope="col">Удео од {formatNumber(composition.total)}</th>
        </tr>
      </thead>
      <tbody>
        {composition.groups.map(({ name, count }) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{formatNumber(count)}</td>
            <td>{percent((count / composition.total) * 100)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const resultCaptions = {
  all: "Сви резултати",
  seated: "Све листе са освојеним мандатима",
};

function resultShares(ballot: ElectionBallot) {
  const results = ballot.results ?? [];
  const showVotes = results.some((row) => voteShare(ballot, row) !== undefined);
  const seatTotal =
    !showVotes && results.some(({ seats }) => seats !== undefined)
      ? ballot.totalSeats
      : undefined;
  const rows = results.map((row) => ({
    ...row,
    percentage:
      seatTotal && row.seats !== undefined
        ? (row.seats / seatTotal) * 100
        : voteShare(ballot, row),
  }));
  const shareLabel = seatTotal
    ? `Удео мандата · укупно ${formatNumber(seatTotal)}`
    : ballot.shareBasis
      ? voteShareLabels[ballot.shareBasis]
      : "Удео гласова";
  return { rows, hasSeatShare: Boolean(seatTotal), shareLabel };
}

function ResultTable({
  ballot,
  nameLabel,
}: {
  ballot: ElectionBallot;
  nameLabel: string;
}) {
  const { rows, hasSeatShare, shareLabel } = resultShares(ballot);
  if (!rows.length) return null;
  const hasShare = rows.some(({ percentage }) => percentage !== undefined);
  const hasVotes = rows.some(({ votes }) => votes !== undefined);
  const hasSeats = rows.some(({ seats }) => seats !== undefined);
  return (
    <table className="elections-results">
      <caption>
        {ballot.resultCoverage
          ? resultCaptions[ballot.resultCoverage]
          : "Издвојени резултати"}
        {ballot.resultScope && ` · ${ballot.resultScope}`}
        {hasShare && <small>{shareLabel}</small>}
      </caption>
      <thead>
        <tr>
          <th scope="col">{nameLabel}</th>
          {hasVotes && <th scope="col">Гласови</th>}
          {hasShare && (
            <th scope="col">
              {hasSeatShare ? "Удео мандата" : "Удео гласова"}
            </th>
          )}
          {hasSeats && <th scope="col">Мандати</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ name, votes, percentage, seats }) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            {hasVotes && (
              <td>{votes === undefined ? "—" : formatNumber(votes)}</td>
            )}
            {hasShare && (
              <td>{percentage === undefined ? "—" : percent(percentage)}</td>
            )}
            {hasSeats && (
              <td>{seats === undefined ? "—" : formatNumber(seats)}</td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const ElectionRecord = memo(function ElectionRecord({
  election,
}: {
  election: Election;
}) {
  const { rows, shareLabel } = resultShares(election);
  const nameLabel =
    election.resultNameLabel ??
    (election.kind === "president" ? "Кандидат" : "Листа / странка");
  const chartRows = rows
    .flatMap(({ name, percentage }) =>
      percentage === undefined ? [] : [{ name, value: percentage }],
    )
    .sort((a, b) => b.value - a.value)
    .slice(0, 2);
  const chartLabel = [shareLabel, election.resultScope]
    .filter(Boolean)
    .join(" · ");
  const { portraits, composition } = election;
  return (
    <article
      className="elections-record"
      id={election.id}
      aria-labelledby={`${election.id}-title`}
    >
      <p className="elections-meta">
        {election.year}. · {electionLevels[election.level]}
        {election.dateLabel && ` · ${election.dateLabel}`}
      </p>
      <h5 id={`${election.id}-title`}>{election.title}</h5>
      <p className="elections-outcome">{election.outcome}</p>
      {chartRows.length > 0 || composition || portraits?.length ? (
        <div className="elections-evidence">
          {chartRows.length > 0 ? (
            <ResultPlot label={chartLabel} rows={chartRows} />
          ) : composition ? (
            <ResultPlot
              label={`${composition.label} · укупно ${formatNumber(composition.total)}`}
              rows={composition.groups.map(({ name, count }) => ({
                name,
                value: (count / composition.total) * 100,
              }))}
            />
          ) : null}
          {portraits && portraits.length > 0 && (
            <div className="elections-portraits">
              {portraits.map(({ name, src, role, dateLabel }) => (
                <figure key={src}>
                  <PortraitImage src={src} width={96} />
                  <figcaption>
                    <strong>{name}</strong>
                    <span>{role}</span>
                    {dateLabel && <small>{dateLabel}</small>}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      ) : null}
      <div className="elections-record-results">
        {election.details && <p>{election.details}</p>}
        <ElectionTurnout election={election} />
        <Participation election={election} />
        <ResultTable ballot={election} nameLabel={nameLabel} />
        {election.firstRound && (
          <section
            className="elections-record-results"
            aria-labelledby={`${election.id}-first-round`}
          >
            <h6 id={`${election.id}-first-round`}>Резултати првог круга</h6>
            <ElectionTurnout election={election.firstRound} />
            <Participation election={election.firstRound} />
            <ResultTable ballot={election.firstRound} nameLabel="Кандидат" />
          </section>
        )}
        <Composition election={election} />
      </div>
      <details className="elections-details">
        <summary>
          <ChevronDown aria-hidden="true" size={16} /> Извори
          <span className="sr-only">{` · ${election.title} · ${election.year}.${election.dateLabel ? ` · ${election.dateLabel}` : ""}`}</span>
        </summary>
        <div className="elections-detail-body">
          <ElectionSources sources={election.sources} />
          {portraits && portraits.length > 0 && (
            <div className="elections-credits">
              <p>Извори портрета · прилагођен исечак и величина</p>
              <ul className="elections-sources">
                {portraits.map(
                  ({ name, credit, sourceUrl, license, licenseUrl }) => (
                    <li key={sourceUrl}>
                      <SourceLink href={sourceUrl}>{name}</SourceLink> · {credit} ·{" "}
                      {licenseUrl ? (
                        <SourceLink href={licenseUrl}>{license}</SourceLink>
                      ) : (
                        license
                      )}
                    </li>
                  ),
                )}
              </ul>
            </div>
          )}
        </div>
      </details>
    </article>
  );
});
