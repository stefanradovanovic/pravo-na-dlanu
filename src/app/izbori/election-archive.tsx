"use client";

import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowDownRight, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  canCompareElections,
  matchesElection,
  voteShare,
} from "@/lib/elections";
import {
  electionKinds,
  voteShareLabels,
  type Election,
  type ElectionEra,
  type ElectionKind,
} from "@/lib/elections-types";
import {
  ElectionRecord,
  PortraitImage,
  ElectionSources,
  ElectionTurnout,
  formatNumber,
} from "./election-record";
import {
  PageIndex,
  PageIndexDrawer,
  entryAtReadingPosition,
} from "@/components/page-index";

type ElectionEraWithYears = ElectionEra & { years: Map<number, Election[]> };
const kindTabs = [
  "assembly",
  "president",
  "local",
  "provincial",
  "delegates",
] as const satisfies readonly ElectionKind[];
const comparisonOptions = [
  { value: "assembly", label: electionKinds.assembly },
  { value: "president", label: electionKinds.president },
];

const highlights = [
  {
    id: "svetoandrejska-skupstina-1858",
    title: "Ко је водио Светоандрејску скупштину?",
  },
  { id: "sfrj-i-srbija-1963", title: "Прва жена на челу скупштинског већа" },
  { id: "predsednik-srj-2000", title: "Први непосредан избор председника СРЈ" },
];

function ArchiveHighlights({
  elections,
  showElection,
}: {
  elections: Election[];
  showElection: (kind: ElectionKind) => void;
}) {
  return (
    <nav className="elections-highlights" aria-label="Издвојено из хронологије">
      {highlights.map(({ id, title }) => {
        const election = elections.find((record) => record.id === id);
        const person = election?.portraits?.[0];
        if (!election || !person) return null;
        return (
          <a
            key={id}
            href={`#${id}`}
            onClick={(event) => {
              if (
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey
              ) {
                // Restore the target before the browser follows the fragment.
                flushSync(() => showElection(election.kind));
              }
            }}
          >
            <PortraitImage src={person.src} width={120} loading="eager" />
            <span>
              <small>
                {election.year}. · {person.name}
              </small>
              <strong>{title}</strong>
            </span>
            <ArrowDownRight size={16} aria-hidden="true" />
          </a>
        );
      })}
    </nav>
  );
}

function groupByYear(elections: Election[]) {
  const years = new Map<number, Election[]>();
  for (const election of elections) {
    const entries = years.get(election.year);
    if (entries) entries.push(election);
    else years.set(election.year, [election]);
  }
  return years;
}

export function ElectionArchive({ eras }: { eras: ElectionEra[] }) {
  const searchInput = useRef<HTMLInputElement>(null);
  const typeStrip = useRef<HTMLDivElement>(null);
  const resultsPanel = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  // Export every record for readers without JavaScript and for incoming fragments.
  const [kind, setKind] = useState<ElectionKind | null>(null);
  const selectedKind = kind ?? kindTabs[0];
  const pendingFragment = useRef("");
  const elections = useMemo(() => eras.flatMap((era) => era.elections), [eras]);

  useLayoutEffect(() => {
    function followFragment(initial: boolean) {
      const id = window.location.hash.slice(1);
      if (!initial && document.getElementById(id)) return;
      const era = eras.find((era) => era.id === id);
      const candidates =
        era?.elections ??
        elections.filter(
          (record) => record.id === id || `godina-${record.year}` === id,
        );
      const targetKind = kindTabs.find((tab) =>
        candidates.some((record) => record.kind === tab),
      );
      if (!initial && !targetKind) return;
      pendingFragment.current = id;
      setQuery("");
      setKind(targetKind ?? kindTabs[0]);
    }
    followFragment(true);
    const onHashChange = () => followFragment(false);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [elections, eras]);

  useLayoutEffect(() => {
    if (kind && pendingFragment.current) {
      document.getElementById(pendingFragment.current)?.scrollIntoView();
      pendingFragment.current = "";
    }
  }, [kind, query]);
  const visibleEras = eras
    .map((era) => {
      const elections = era.elections.filter((election) =>
        matchesElection(election, query, kind ?? "all", era.title),
      );
      return { ...era, elections, years: groupByYear(elections) };
    })
    .filter(({ elections }) => elections.length);
  const index = {
    title: "Периоди",
    label: "Историјски периоди",
    contentId: "election-timeline",
    barId: "vrsta-izbora",
    items: visibleEras.map(({ id, title, period, years }) => ({
      id,
      label: title,
      detail: period,
      overviewLabel: "Почетак периода",
      children: Array.from(years.keys(), (year) => ({
        id: `godina-${year}`,
        label: `${year}.`,
      })),
    })),
  };
  const count = visibleEras.reduce(
    (total, { elections }) => total + elections.length,
    0,
  );
  const filtered = Boolean(query.trim()) || selectedKind !== kindTabs[0];
  const hasResults = count > 0;

  useLayoutEffect(() => {
    const tab = typeStrip.current?.querySelector<HTMLElement>(
      '[role="tab"][aria-selected="true"]',
    );
    const scroller = tab?.closest<HTMLElement>(".elections-type-scroll");
    if (!tab || !scroller) return;
    const bounds = scroller.getBoundingClientRect();
    const item = tab.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right) {
      scroller.scrollLeft +=
        item.left - bounds.left - (bounds.width - item.width) / 2;
    }
  }, [selectedKind, hasResults]);

  function changeKind(value: string | null) {
    const nextKind = kindTabs.find((tab) => tab === value);
    if (!nextKind || nextKind === kind) return;

    const timeline = timelineRef.current;
    const strip = typeStrip.current;
    const row =
      timeline && strip
        ? entryAtReadingPosition(
            timeline,
            strip.getBoundingClientRect().bottom + 1,
          )
        : undefined;
    if (!row) {
      setKind(nextKind);
      return;
    }

    // Read the new year's position after the filtered records are in the DOM.
    flushSync(() => setKind(nextKind));
    const rows =
      resultsPanel.current?.querySelectorAll<HTMLElement>("[data-year]");
    const year = Number(row.dataset.year);
    const distance = (row: HTMLElement) =>
      Math.abs(Number(row.dataset.year) - year);
    const [closest] = Array.from(rows ?? []).sort(
      (a, b) => distance(a) - distance(b),
    );
    (closest ?? resultsPanel.current)?.scrollIntoView({
      block: "start",
      behavior: "instant",
    });
  }

  return (
    <>
      <ArchiveHighlights
        elections={elections}
        showElection={(nextKind) => {
          setQuery("");
          setKind(nextKind);
        }}
      />
      <Tabs
        className="elections-archive-tabs"
        value={selectedKind}
        onValueChange={changeKind}
      >
        <div className="elections-lookup">
          <div className="elections-field elections-search">
            <label htmlFor="election-search">Пронађи изборе</label>
            <Input
              id="election-search"
              ref={searchInput}
              type="search"
              placeholder="Година, име, странка или место"
              value={query}
              onValueChange={setQuery}
            />
          </div>
          <ElectionComparison elections={elections} />
        </div>
        <div id="vrsta-izbora" className="elections-type-bar" ref={typeStrip}>
          {hasResults && (
            <div className="page-index-trigger">
              <PageIndexDrawer {...index} />
            </div>
          )}
          <div className="elections-type-scroll">
            <TabsList variant="line" aria-label="Врста избора">
              {kindTabs.map((tab) => (
                <TabsTrigger key={tab} value={tab}>
                  {electionKinds[tab]}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        </div>
        <p role="status" className="elections-search-status">
          {filtered ? `Пронађени записи: ${count}` : ""}
        </p>
        <TabsContent ref={resultsPanel} value={selectedKind}>
          {hasResults ? (
            <div className="elections-archive-layout">
              <PageIndex {...index} />
              <div
                id={index.contentId}
                ref={timelineRef}
                className="elections-timeline"
              >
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
                  searchInput.current?.focus();
                }}
              >
                Очисти претрагу
              </Button>
            </div>
          )}
        </TabsContent>
      </Tabs>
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

function EraSection({ era }: { era: ElectionEraWithYears }) {
  return (
    <section
      className="elections-era"
      id={era.id}
      tabIndex={-1}
      aria-labelledby={`${era.id}-title`}
    >
      <header>
        <p className="elections-period">{era.period}</p>
        <h3 id={`${era.id}-title`}>{era.title}</h3>
        <p className="heading-description">{era.description}</p>
      </header>
      {Array.from(era.years, ([year, elections]) => (
        <div
          className="elections-year"
          id={`godina-${year}`}
          data-year={year}
          data-index-entry=""
          tabIndex={-1}
          key={year}
        >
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

const ElectionComparison = memo(function ElectionComparison({
  elections,
}: {
  elections: Election[];
}) {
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
          {[first, second].map((election) => {
            const leader = election.results?.[0];
            const share = leader && voteShare(election, leader);
            return (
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
                    {share !== undefined &&
                      election.shareBasis &&
                      ` (${formatNumber(share)}% ${voteShareLabels[election.shareBasis].toLowerCase()})`}
                  </p>
                )}
                {election.resultScope && (
                  <p className="elections-meta">{election.resultScope}</p>
                )}
                <ElectionTurnout election={election} />
                <p>{election.details}</p>
                <ElectionSources sources={election.sources} />
              </div>
            );
          })}
        </div>
      </div>
    </details>
  );
});
