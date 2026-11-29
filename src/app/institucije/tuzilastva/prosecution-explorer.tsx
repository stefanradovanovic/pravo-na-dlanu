"use client";

import type { ProsecutionHierarchyOffice } from "@/lib/prosecution-hierarchy";
import { searchProsecutionOffices } from "@/lib/prosecution-hierarchy-search";
import { HierarchyExplorer } from "../hierarchy/hierarchy-explorer";

export function ProsecutionExplorer({
  offices,
}: {
  offices: ProsecutionHierarchyOffice[];
}) {
  return (
    <HierarchyExplorer
      offices={offices}
      search={searchProsecutionOffices}
      countLabel={`Тужилаштава у мрежи · ${offices.length}`}
    />
  );
}
