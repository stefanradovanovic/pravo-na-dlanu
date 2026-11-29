"use client";

import { useMemo } from "react";
import type { CourtMapEntry } from "@/lib/court-hierarchy";
import { searchCourtMap } from "@/lib/court-hierarchy-search";
import type { HierarchyConnection } from "@/lib/institution-hierarchy";
import {
  EntryLink,
  HierarchyExplorer,
  type HierarchyDetailsProps,
} from "../hierarchy/hierarchy-explorer";

const relationLabels = {
  higher: ["Непосредно виши суд", "Непосредно нижи судови"],
  conditional: [
    "Виши суд за одређене жалбе и унутрашње уређење",
    "Основни судови за које је надлежан у одређеним питањима",
  ],
  appellate: [
    "Непосредно виши апелациони суд",
    "Основни судови у апелационом подручју",
  ],
  department: ["Суд коме припада одељење", "Одељења ван седишта суда"],
  territory: [
    "Одељења чије подручје обухвата подручје овог суда",
    "Подручје одељења одређено је према овим судовима",
  ],
  transfer: ["Надлежност привремено врши", "Привремено преузета надлежност"],
} satisfies Record<HierarchyConnection["kind"], [string, string]>;

function CourtDetails({
  entry,
  entries,
  connections,
  onSelect,
}: HierarchyDetailsProps<CourtMapEntry>) {
  const index = useMemo(
    () => new Map(entries.map((entry) => [entry.id, entry])),
    [entries],
  );
  const groups = new Map<string, CourtMapEntry[]>();
  for (const edge of connections) {
    if (edge.parentId !== entry.id && edge.childId !== entry.id) continue;
    const upward = edge.childId === entry.id;
    const label = relationLabels[edge.kind][upward ? 0 : 1];
    const group = groups.get(label) ?? [];
    group.push(index.get(upward ? edge.parentId : edge.childId)!);
    groups.set(label, group);
  }
  return (
    <>
      <p>{entry.area}</p>
      {entry.level === "basic" && (
        <p>
          О жалби на пресуду у спору мале вредности одлучује виши суд. О жалби
          на пресуду у спору о отказу уговора о раду одлучује апелациони суд.
        </p>
      )}
      {Array.from(groups, ([label, neighbors]) => (
        <section key={label} className="prosecution-relations">
          <h3>{label}</h3>
          <ul aria-label={label} className="prosecution-office-list">
            {neighbors.map((neighbor) => (
              <li key={neighbor.id}>
                <EntryLink office={neighbor} onSelect={onSelect} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function CourtExplorer({
  entries,
  connections,
}: {
  entries: CourtMapEntry[];
  connections: HierarchyConnection[];
}) {
  const courtCount = entries.filter(
    (entry) => entry.level !== "department" && entry.level !== "constitutional",
  ).length;
  const departmentCount = entries.filter(
    (entry) => entry.level === "department",
  ).length;
  return (
    <HierarchyExplorer
      offices={entries}
      courtConnections={connections}
      search={searchCourtMap}
      countLabel={`Судови опште и посебне надлежности · ${courtCount} · Одељења ван седишта · ${departmentCount} · Уставни суд`}
      Details={CourtDetails}
    />
  );
}
