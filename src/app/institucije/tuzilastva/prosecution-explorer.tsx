"use client";

import { useMemo, useRef, useState } from "react";
import { ChevronDown, ListTree, Network } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ProsecutionHierarchyOffice } from "@/lib/prosecution-hierarchy";
import { searchProsecutionOffices } from "@/lib/prosecution-hierarchy-search";
import { InstitutionSearchInput } from "../institution-search-input";
import { InstitutionSources } from "../institution-sources";
import { useInstitutionFragment } from "../use-institution-fragment";
import {
  ProsecutionMap,
  type OfficeLinkHandler,
  type ProsecutionBranch,
} from "./prosecution-map";
import "./prosecution-explorer.css";

function buildHierarchy(offices: ProsecutionHierarchyOffice[]) {
  const branches = new Map<string, ProsecutionBranch>(
    offices.map((office) => [office.id, { office, children: [] }]),
  );
  const roots: ProsecutionBranch[] = [];
  for (const branch of branches.values()) {
    const parent =
      branch.office.parentId && branches.get(branch.office.parentId);
    if (parent) parent.children.push(branch);
    else roots.push(branch);
  }
  return { roots, branches };
}

function ancestryOf(
  branch: ProsecutionBranch | undefined,
  branches: Map<string, ProsecutionBranch>,
) {
  const ancestry: ProsecutionHierarchyOffice[] = [];
  let current = branch;
  while (current) {
    ancestry.push(current.office);
    const { parentId } = current.office;
    current = parentId ? branches.get(parentId) : undefined;
  }
  return ancestry.reverse();
}

function OfficeLink({
  office,
  onSelect,
  current,
}: {
  office: ProsecutionHierarchyOffice;
  onSelect: OfficeLinkHandler;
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

function OfficeList({
  branches,
  ancestry,
  selectedId,
  onSelect,
}: {
  branches: ProsecutionBranch[];
  ancestry: Set<string>;
  selectedId: string | undefined;
  onSelect: OfficeLinkHandler;
}) {
  return (
    <ul className="prosecution-office-list">
      {branches.map(({ office, children }) => (
        <li key={office.id}>
          <OfficeLink
            office={office}
            onSelect={onSelect}
            current={selectedId === office.id}
          />
          {children.length > 0 && (
            <details
              open={
                office.level === "supreme" ||
                ancestry.has(office.id) ||
                undefined
              }
            >
              <summary
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                <ChevronDown aria-hidden="true" />
                Нижа тужилаштва ({children.length})
              </summary>
              <OfficeList
                branches={children}
                ancestry={ancestry}
                selectedId={selectedId}
                onSelect={onSelect}
              />
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

export function ProsecutionExplorer({
  offices,
}: {
  offices: ProsecutionHierarchyOffice[];
}) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState("map");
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
  const mapTab = useRef<HTMLButtonElement>(null);
  const searching = query.trim().length > 0;
  const results = useMemo(
    () => searchProsecutionOffices(offices, query),
    [offices, query],
  );

  function selectOffice(id: string, trigger: HTMLElement | null) {
    if (window.location.hash === `#${id}`) return;
    if (selected) {
      window.history.replaceState(window.history.state, "", `#${id}`);
    } else {
      opener.current = trigger;
      window.history.pushState(null, "", `#${id}`);
    }
    window.dispatchEvent(new Event("hashchange"));
  }

  function clearSelection() {
    if (!selected) return;
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
    window.dispatchEvent(new Event("hashchange"));
  }

  function handleOfficeLink(
    event: Parameters<OfficeLinkHandler>[0],
    id: string,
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
    selectOffice(id, event.currentTarget);
  }

  return (
    <div className="prosecution-explorer">
      <form
        role="search"
        aria-label="Претрага јавних тужилаштава"
        className="prosecution-search"
        onSubmit={(event) => {
          event.preventDefault();
          if (results[0])
            selectOffice(
              results[0].id,
              event.currentTarget.querySelector("input"),
            );
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setQuery("");
        }}
      >
        <InstitutionSearchInput
          label="Претрага тужилаштава"
          placeholder="Пронађите тужилаштво или град"
          value={query}
          onValueChange={setQuery}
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
              : "Нема тужилаштава за овај упит."
            : `Тужилаштава у мрежи · ${offices.length}`}
        </p>
        {searching && results.length > 0 && (
          <ul className="prosecution-office-list">
            {results.map((office) => (
              <li key={office.id}>
                <OfficeLink
                  office={office}
                  onSelect={handleOfficeLink}
                  current={selectedId === office.id}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="prosecution-workspace">
        <Tabs value={view} onValueChange={(value) => value && setView(value)}>
          <TabsList variant="line" aria-label="Приказ тужилаштава">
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
            <ProsecutionMap
              roots={roots}
              selectedId={selectedId}
              highlighted={highlighted}
              onSelect={handleOfficeLink}
              onReset={clearSelection}
            />
          </TabsContent>
          <TabsContent value="list">
            <OfficeList
              branches={roots}
              selectedId={selectedId}
              ancestry={ancestors}
              onSelect={handleOfficeLink}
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
            initialFocus="content"
            finalFocus={() =>
              opener.current?.isConnected ? opener.current : mapTab.current
            }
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
                  {ancestry.length > 1 && (
                    <div className="prosecution-relations">
                      <h3 id="prosecution-ancestry">Пут од врха хијерархије</h3>
                      <ol
                        aria-labelledby="prosecution-ancestry"
                        className="prosecution-office-list"
                      >
                        {ancestry.map((office) => (
                          <li key={office.id}>
                            <OfficeLink
                              office={office}
                              onSelect={handleOfficeLink}
                              current={selectedId === office.id}
                            />
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {selected.children.length > 0 && (
                    <div className="prosecution-relations">
                      <h3 id="prosecution-children">
                        Непосредно нижа тужилаштва
                      </h3>
                      <ul
                        aria-labelledby="prosecution-children"
                        className="prosecution-office-list"
                      >
                        {selected.children.map(({ office }) => (
                          <li key={office.id}>
                            <OfficeLink
                              office={office}
                              onSelect={handleOfficeLink}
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
