"use client";

import { useMemo, useRef, useState } from "react";
import { ChevronDown, ListTree, LocateFixed, Network } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { normalizeCourtSearch } from "@/lib/court-search";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  HierarchyEntry,
  HierarchyContent,
} from "@/lib/institution-hierarchy";
import { searchHierarchyEntries } from "@/lib/hierarchy-search";
import { OfficeVisitDetails } from "./office-visit-details";
import { LocalPlaceDetails } from "./local-place-details";
import { InstitutionSearchInput } from "../institution-search-input";
import { InstitutionSources } from "../institution-sources";
import { useInstitutionFragment } from "../use-institution-fragment";
import {
  HierarchyMap,
  type EntryLinkHandler,
  type HierarchyBranch,
  type MapSearchTarget,
} from "./hierarchy-map";
import "./hierarchy-explorer.css";

function buildHierarchy<T extends HierarchyEntry>(offices: T[]) {
  const branches = new Map<string, HierarchyBranch<T>>(
    offices.map((office) => [office.id, { office, children: [] }]),
  );
  const roots: HierarchyBranch<T>[] = [];
  for (const branch of branches.values()) {
    const parent =
      branch.office.parentId && branches.get(branch.office.parentId);
    if (parent) parent.children.push(branch);
    else roots.push(branch);
  }
  return { roots, branches };
}

function ancestryOf(
  branch: HierarchyBranch | undefined,
  branches: Map<string, HierarchyBranch>,
) {
  const ancestry: HierarchyEntry[] = [];
  let current = branch;
  while (current) {
    ancestry.push(current.office);
    const { parentId } = current.office;
    current = parentId ? branches.get(parentId) : undefined;
  }
  return ancestry.reverse();
}

function EntryLink({
  office,
  onSelect,
  current,
}: {
  office: HierarchyEntry;
  onSelect: EntryLinkHandler;
  current?: boolean;
}) {
  return (
    <a
      href={`#${office.id}`}
      className={buttonVariants({
        variant: "ghost",
        size: "sm",
        className: "prosecution-office-link",
      })}
      aria-current={current ? "true" : undefined}
      onClick={(event) => onSelect(event, office.id)}
    >
      {office.name}
    </a>
  );
}

function EntryList({
  branches,
  ancestry,
  selectedId,
  onSelect,
  childrenLabel,
  locate,
}: {
  branches: HierarchyBranch[];
  ancestry: Set<string>;
  selectedId: string | undefined;
  onSelect: EntryLinkHandler;
  childrenLabel: string;
  locate: (id: string) => void;
}) {
  return (
    <ul className="prosecution-office-list">
      {branches.map(({ office, children }) => (
        <li key={office.id}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <EntryLink
              office={office}
              onSelect={onSelect}
              current={selectedId === office.id}
            />
            <Button
              size="sm"
              variant="ghost"
              onClick={() => locate(office.id)}
              aria-label={`Прикажи на мапи · ${office.name}`}
            >
              <LocateFixed aria-hidden="true" />
              На мапи
            </Button>
          </div>
          {children.length > 0 && (
            <details
              open={
                (!office.parentId && office.placement !== "row") ||
                ancestry.has(office.id) ||
                undefined
              }
            >
              <summary
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                <ChevronDown aria-hidden="true" />
                {childrenLabel} ({children.length})
              </summary>
              <EntryList
                branches={children}
                ancestry={ancestry}
                selectedId={selectedId}
                onSelect={onSelect}
                childrenLabel={childrenLabel}
                locate={locate}
              />
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

export function HierarchyExplorer({
  entries: offices,
  copy: labels,
  countLabel,
  connections,
  visitInformation,
  localProfiles,
  guides,
}: HierarchyContent) {
  const [query, setQuery] = useState("");
  const [chosenTarget, setChosenTarget] = useState<MapSearchTarget>();
  const [view, setView] = useState("map");
  const [lastEntryId, setLastEntryId] = useState<string>();
  const fragment = useInstitutionFragment();
  const { roots, branches } = useMemo(() => buildHierarchy(offices), [offices]);
  const selected = fragment ? branches.get(fragment) : undefined;
  const selectedId = selected?.office.id;
  const ancestry = ancestryOf(selected, branches);
  const ancestors = new Set(ancestry.map(({ id }) => id));
  const highlighted = new Set(ancestors);
  for (const child of selected?.children ?? [])
    highlighted.add(child.office.id);
  const opener = useRef<HTMLElement | null>(null);
  const openedFromSearch = useRef(false);
  const workspace = useRef<HTMLDivElement>(null);
  const mapTab = useRef<HTMLButtonElement>(null);
  const searching = query.trim().length > 0;
  const results = useMemo(
    () => searchHierarchyEntries(offices, query),
    [offices, query],
  );
  const normalizedQuery = normalizeCourtSearch(query);
  const specificMatch =
    results.length === 1
      ? results[0]
      : results.find(
          ({ name }) => normalizeCourtSearch(name) === normalizedQuery,
        );
  const matchId = specificMatch?.id;
  const automaticTarget = useMemo(
    () => (matchId ? { id: matchId } : undefined),
    [matchId],
  );
  const searchTarget = chosenTarget ?? automaticTarget;
  const guideEntry =
    selected?.office ??
    branches.get(searchTarget?.id ?? lastEntryId ?? "")?.office;
  const guide = guideEntry?.guideKey && guides?.[guideEntry.guideKey];
  const relationGroups = new Map<string, HierarchyEntry[]>();
  if (selected && labels.relationHeadings) {
    for (const edge of connections ?? []) {
      const incoming = edge.childId === selectedId;
      if (!incoming && edge.parentId !== selectedId) continue;
      const title = labels.relationHeadings[edge.kind]?.[incoming ? 0 : 1];
      const neighbor = branches.get(incoming ? edge.parentId : edge.childId);
      if (!title || !neighbor) continue;
      const group = relationGroups.get(title) ?? [];
      group.push(neighbor.office);
      relationGroups.set(title, group);
    }
  }

  function changeQuery(value: string) {
    setQuery(value);
    setChosenTarget(undefined);
  }

  function locateResult(id: string, focus: boolean) {
    setLastEntryId(id);
    setView("map");
    setChosenTarget({ id, focus });
  }

  function selectOffice(
    id: string,
    trigger: HTMLElement | null,
    fromSearch = false,
  ) {
    if (window.location.hash === `#${id}`) return;
    setLastEntryId(id);
    if (fromSearch) locateResult(id, false);
    if (selected) {
      window.history.replaceState(window.history.state, "", `#${id}`);
    } else {
      opener.current = trigger;
      openedFromSearch.current = fromSearch;
      window.history.pushState(null, "", `#${id}`);
    }
    window.dispatchEvent(new Event("hashchange"));
  }

  function clearSelection() {
    if (!selected) return;
    setLastEntryId(selected.office.id);
    if (openedFromSearch.current) locateResult(selected.office.id, true);
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
    window.dispatchEvent(new Event("hashchange"));
  }

  function handleEntryLink(
    event: Parameters<EntryLinkHandler>[0],
    id: string,
    fromSearch = false,
  ) {
    if (
      event.button ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    selectOffice(id, event.currentTarget, fromSearch);
  }

  return (
    <div className="prosecution-explorer">
      <form
        role="search"
        aria-label={labels.form}
        className="prosecution-search"
        onSubmit={(event) => {
          event.preventDefault();
          const result = specificMatch ?? results[0];
          if (result)
            selectOffice(
              result.id,
              event.currentTarget.querySelector("input"),
              true,
            );
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") changeQuery("");
        }}
      >
        <InstitutionSearchInput
          label={labels.search}
          placeholder={labels.placeholder}
          value={query}
          onValueChange={changeQuery}
        />
      </form>
      <section
        className="prosecution-search-results"
        aria-label="Резултати претраге"
      >
        <p role="status" className="prosecution-caption">
          {searching
            ? results.length
              ? `Број резултата · ${results.length}`
              : labels.empty
            : countLabel}
        </p>
        {searching && results.length > 0 && (
          <ul className="prosecution-office-list">
            {results.map((office) => (
              <li
                key={office.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1"
              >
                <EntryLink
                  office={office}
                  onSelect={(event, id) => handleEntryLink(event, id, true)}
                  current={(selectedId ?? searchTarget?.id) === office.id}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  title="Прикажи на мапи"
                  aria-label={`Прикажи на мапи · ${office.name}`}
                  onClick={() => locateResult(office.id, true)}
                >
                  <LocateFixed aria-hidden="true" />
                  На мапи
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="prosecution-workspace" ref={workspace}>
        <Tabs value={view} onValueChange={(value) => value && setView(value)}>
          <TabsList variant="line" aria-label={labels.views}>
            <TabsTrigger value="map" ref={mapTab}>
              <Network aria-hidden="true" />
              Мапа
            </TabsTrigger>
            <TabsTrigger value="list">
              <ListTree aria-hidden="true" />
              Списак
            </TabsTrigger>
          </TabsList>
          <TabsContent value="map">
            <HierarchyMap
              roots={roots}
              selectedId={selectedId}
              searchTarget={view === "map" ? searchTarget : undefined}
              highlighted={highlighted}
              onSelect={handleEntryLink}
              onReset={() => {
                clearSelection();
                setLastEntryId(undefined);
                changeQuery("");
              }}
              copy={labels}
              mapConnections={connections}
            />
            {guide && guideEntry && (
              <section
                className="mt-6"
                aria-label={guide.title + " · " + guideEntry.seat}
              >
                <h2 className="font-semibold">
                  {guide.title} · {guideEntry.seat}
                </h2>
                <div className="mt-3 grid gap-4 lg:grid-cols-3">
                  {guide.sections.map((section) => (
                    <div key={section.title}>
                      <h3 className="font-semibold">{section.title}</h3>
                      <p>{section.text}</p>
                    </div>
                  ))}
                </div>
                <details className="mt-3">
                  <summary>Правни основ</summary>
                  <InstitutionSources sources={guide.sources} />
                </details>
              </section>
            )}
          </TabsContent>
          <TabsContent value="list">
            <EntryList
              branches={roots}
              selectedId={selectedId}
              ancestry={ancestors}
              onSelect={handleEntryLink}
              childrenLabel={labels.children}
              locate={(id) => locateResult(id, true)}
            />
          </TabsContent>
        </Tabs>
        <Dialog
          open={Boolean(selected)}
          onOpenChange={(open) => {
            if (!open) clearSelection();
          }}
        >
          <DialogContent
            className="max-h-[calc(100dvh-var(--space-16))] md:w-xl"
            initialFocus="content"
            finalFocus={() => {
              if (openedFromSearch.current) {
                const match =
                  workspace.current?.querySelector<HTMLAnchorElement>(
                    "[data-search-match]",
                  );
                if (match) return match;
              }
              return opener.current?.isConnected
                ? opener.current
                : mapTab.current;
            }}
          >
            {selected && (
              <>
                <DialogHeader>
                  <DialogTitle>{selected.office.name}</DialogTitle>
                  <DialogDescription>{selected.office.role}</DialogDescription>
                </DialogHeader>
                <div
                  key={selected.office.id}
                  className="prosecution-details-body"
                >
                  {selected.office.transitionalNote && (
                    <p className="prosecution-transition">
                      {selected.office.transitionalNote}
                    </p>
                  )}
                  {visitInformation && (
                    <OfficeVisitDetails office={selected.office} />
                  )}
                  {localProfiles && (
                    <LocalPlaceDetails
                      office={selected.office}
                      profile={localProfiles[selected.office.seat]}
                    />
                  )}
                  {selected.office.paragraphs?.map((text) => (
                    <p key={text}>{text}</p>
                  ))}
                  {Array.from(relationGroups, ([label, neighbors]) => (
                    <section key={label} className="prosecution-relations">
                      <h3>{label}</h3>
                      <ul
                        aria-label={label}
                        className="prosecution-office-list"
                      >
                        {neighbors.map((office) => (
                          <li key={office.id}>
                            <EntryLink
                              office={office}
                              onSelect={handleEntryLink}
                            />
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                  {!labels.relationHeadings && ancestry.length > 1 && (
                    <div className="prosecution-relations">
                      <h3 id="prosecution-ancestry">Пут од врха хијерархије</h3>
                      <ol
                        aria-labelledby="prosecution-ancestry"
                        className="prosecution-office-list"
                      >
                        {ancestry.map((office) => (
                          <li key={office.id}>
                            <EntryLink
                              office={office}
                              onSelect={handleEntryLink}
                              current={selectedId === office.id}
                            />
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {!labels.relationHeadings && selected.children.length > 0 && (
                    <div className="prosecution-relations">
                      <h3 id="prosecution-children">
                        {labels.childHeading ?? labels.children}
                      </h3>
                      <ul
                        aria-labelledby="prosecution-children"
                        className="prosecution-office-list"
                      >
                        {selected.children.map(({ office }) => (
                          <li key={office.id}>
                            <EntryLink
                              office={office}
                              onSelect={handleEntryLink}
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <InstitutionSources sources={selected.office.sources} />
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
