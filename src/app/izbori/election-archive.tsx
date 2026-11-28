"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { canCompareElections, matchesElection } from "@/lib/elections";
import {
  electionKinds,
  electionLevels,
  type Election,
  type ElectionEra,
  type ElectionKind,
  type ElectionSource,
} from "@/lib/elections-types";

const formatNumber = new Intl.NumberFormat("sr-Cyrl", {
  maximumFractionDigits: 2,
}).format;
const kindOptions = [
  { value: "all", label: "Све врсте" },
  ...Object.entries(electionKinds).map(([value, label]) => ({ value, label })),
];
const comparisonOptions = [
  { value: "assembly", label: electionKinds.assembly },
  { value: "president", label: electionKinds.president },
];

export function ElectionArchive({ eras }: { eras: ElectionEra[] }) {
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<ElectionKind | "all">("all");
  const visibleEras = eras
    .map((era) => ({
      ...era,
      elections: era.elections.filter((election) =>
        matchesElection(election, query, kind, era.title),
      ),
    }))
    .filter(({ elections }) => elections.length);
  const count = visibleEras.reduce(
    (total, { elections }) => total + elections.length,
    0,
  );
  const filtered = Boolean(query.trim()) || kind !== "all";

  return (
    <>
      <div className="elections-lookup">
        <div className="elections-filters">
          <div className="elections-field">
            <label htmlFor="election-search">Пронађи изборе</label>
            <Input
              id="election-search"
              ref={searchInput}
              type="search"
              placeholder="Нпр. 1990, председнички, Војводина"
              value={query}
              onValueChange={setQuery}
            />
          </div>
          <ElectionSelect
            id="election-kind"
            label="Врста избора"
            value={kind}
            options={kindOptions}
            onChange={(value) => setKind(value as ElectionKind | "all")}
          />
        </div>
        <p role="status" className="elections-search-status">
          {filtered ? `Пронађени записи: ${count}` : ""}
        </p>
        <ElectionComparison
          elections={eras.flatMap(({ elections }) => elections)}
        />
      </div>
      {count ? (
        <div className="elections-archive-layout">
          <nav
            aria-label="Историјски периоди"
            className="elections-era-navigation"
          >
            <p>Периоди</p>
            <ul>
              {visibleEras.map(({ id, period, title }) => (
                <li key={id}>
                  <a href={`#${id}`}>
                    <span>{title}</span>
                    <small>{period}</small>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="elections-timeline">
            {visibleEras.map((era) => (
              <EraSection key={era.id} era={era} />
            ))}
          </div>
        </div>
      ) : (
        <div className="elections-empty">
          <p>Нема записа за ову претрагу.</p>
          <Button
            variant="outline"
            onClick={() => {
              setQuery("");
              setKind("all");
              searchInput.current?.focus();
            }}
          >
            Прикажи све изборе
          </Button>
        </div>
      )}
    </>
  );
}

function ElectionSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="elections-field">
      <span id={`${id}-label`}>{label}</span>
      <Select
        items={options}
        value={value}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
      >
        <SelectTrigger id={id} aria-labelledby={`${id}-label`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {options.map((option) => (
            <SelectItem value={option.value} key={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function EraSection({ era }: { era: ElectionEra }) {
  const years = new Map<number, Election[]>();
  for (const election of era.elections) {
    const entries = years.get(election.year);
    if (entries) entries.push(election);
    else years.set(election.year, [election]);
  }
  return (
    <section
      className="elections-era"
      id={era.id}
      aria-labelledby={`${era.id}-title`}
    >
      <header>
        <p className="elections-period">{era.period}</p>
        <h3 id={`${era.id}-title`}>{era.title}</h3>
        <p className="heading-description">{era.description}</p>
      </header>
      {Array.from(years, ([year, elections]) => (
        <div className="elections-year" key={year}>
          <h4 className="elections-year-label">{year}.</h4>
          <div className="elections-entries">
            {elections.map((election) => (
              <ElectionRecord key={election.id} election={election} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function ElectionRecord({ election }: { election: Election }) {
  return (
    <article
      className="elections-record"
      id={election.id}
      aria-labelledby={`${election.id}-title`}
    >
      <p className="elections-meta">
        {electionLevels[election.level]}
        {election.dateLabel && ` · ${election.dateLabel}`}
      </p>
      <h5 id={`${election.id}-title`}>{election.title}</h5>
      <p className="elections-outcome">{election.outcome}</p>
      <details className="elections-details">
        <summary>
          <ChevronDown aria-hidden="true" size={16} />
          {election.results ? "Резултати и извори" : "Детаљи и извори"}
          <span className="sr-only">{` · ${election.title}, ${election.dateLabel ?? ""} ${election.year}.`}</span>
        </summary>
        <div className="elections-detail-body">
          {election.details && <p>{election.details}</p>}
          {election.results && <ResultTable election={election} />}
          <ElectionSources sources={election.sources} />
        </div>
      </details>
    </article>
  );
}

function ResultTable({ election }: { election: Election }) {
  const rows = election.results ?? [];
  const showVotes = rows.some(({ votes }) => votes !== undefined);
  const showShare = rows.some(({ share }) => share !== undefined);
  const showSeats = rows.some(({ seats }) => seats !== undefined);
  return (
    <table className="elections-results">
      <caption>Издвојени резултати</caption>
      <thead>
        <tr>
          <th scope="col">
            {election.kind === "president" ? "Кандидат" : "Листа / странка"}
          </th>
          {showVotes && <th scope="col">Гласови</th>}
          {showShare && <th scope="col">Удео</th>}
          {showSeats && <th scope="col">Мандати</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ name, votes, seats, share }) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            {showVotes && (
              <td>{votes === undefined ? "—" : formatNumber(votes)}</td>
            )}
            {showShare && (
              <td>{share === undefined ? "—" : `${formatNumber(share)}%`}</td>
            )}
            {showSeats && (
              <td>{seats === undefined ? "—" : formatNumber(seats)}</td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ElectionSources({ sources }: { sources: ElectionSource[] }) {
  return (
    <ul className="elections-sources">
      {sources.map(({ title, href }) => (
        <li key={href}>
          <a href={href}>{title}</a>
        </li>
      ))}
    </ul>
  );
}

function ElectionComparison({ elections }: { elections: Election[] }) {
  const [kind, setKind] = useState<"assembly" | "president">("assembly");
  const [selection, setSelection] = useState<[string, string]>(["", ""]);
  const comparable = elections.filter(
    (election) => election.comparison === kind,
  );
  const first =
    comparable.find(({ id }) => id === selection[0]) ?? comparable[0];
  const compatible = comparable.filter((election) =>
    canCompareElections(first, election),
  );
  const second =
    compatible.find(({ id }) => id === selection[1]) ?? compatible[0];
  const option = ({ id, year, dateLabel }: Election) => ({
    value: id,
    label: `${year}. · ${dateLabel}`,
  });

  return (
    <details className="elections-details elections-compare">
      <summary>
        <ChevronDown aria-hidden="true" size={16} /> Упореди два избора
      </summary>
      <div className="elections-detail-body">
        <p>
          Упореди изборе за исту републичку институцију. Правила и услови
          гласања могли су да се мењају између година.
        </p>
        <div className="elections-compare-fields">
          <ElectionSelect
            id="compare-kind"
            label="Шта поредиш"
            value={kind}
            options={comparisonOptions}
            onChange={(value) => {
              setKind(value as typeof kind);
              setSelection(["", ""]);
            }}
          />
          <ElectionSelect
            id="compare-first"
            label="Први избори"
            value={first.id}
            options={comparable.map(option)}
            onChange={(value) => setSelection([value, second.id])}
          />
          <ElectionSelect
            id="compare-second"
            label="Други избори"
            value={second.id}
            options={compatible.map(option)}
            onChange={(value) => setSelection([first.id, value])}
          />
        </div>
        <div className="elections-comparison-results">
          {[first, second].map((election) => (
            <div className="elections-comparison-result" key={election.id}>
              <h3>
                {election.year}. · {election.dateLabel}
              </h3>
              <p className="elections-outcome">{election.outcome}</p>
              {election.totalSeats &&
                election.results?.[0]?.seats !== undefined && (
                  <meter
                    className="elections-seat-meter"
                    min={0}
                    max={election.totalSeats}
                    value={election.results[0].seats}
                    aria-label={`Мандати првопласиране листе, ${election.year}.`}
                  />
                )}
              {election.results?.[0]?.votes !== undefined && (
                <p className="elections-meta">
                  Гласови за прво место ·{" "}
                  {formatNumber(election.results[0].votes)}
                  {election.results[0].share !== undefined &&
                    ` (${formatNumber(election.results[0].share)}%)`}
                </p>
              )}
              <p>{election.details}</p>
              <ElectionSources sources={election.sources} />
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
