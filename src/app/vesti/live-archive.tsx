"use client";

import { useSyncExternalStore, useMemo } from "react";
import { PageIndex, PageIndexDrawer } from "@/components/page-index";
import type { TimelineView } from "@/lib/timeline-view";
import { LegacyDateLink } from "./legacy-date-link";

const subscribe = () => () => {};
function liveSlot() {
  return document.querySelector<HTMLElement>("#hronologija[data-live-index]");
}

export function LiveArchive({
  items,
  html,
  root,
}: Pick<TimelineView, "items" | "html"> & { root: boolean }) {
  // The edge replaces only the reports. Hydrate the exported index first,
  // then bind the interactive controls to the same snapshot as the reports.
  const slot = useSyncExternalStore(subscribe, liveSlot, () => null);
  const entries = useMemo(
    () =>
      slot ? JSON.parse(decodeURIComponent(slot.dataset.liveIndex!)) : items,
    [slot, items],
  );
  const index = {
    items: entries,
    contentId: "hronologija",
    barId: "izbor-datuma",
    title: "Изабери датум",
    label: "Архива по датумима",
  };
  return (
    <>
      {root && <LegacyDateLink key={slot ? "live" : "static"} />}
      <div id={index.barId} className="page-index-trigger timeline-date-bar">
        <PageIndexDrawer {...index} />
      </div>
      <div className="timeline-layout">
        <PageIndex key={slot ? "live" : "static"} {...index} jumpOnGroupOpen />
        <div
          id="hronologija"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: slot?.innerHTML ?? html }}
        />
        <span hidden id="timeline-end" />
      </div>
    </>
  );
}
