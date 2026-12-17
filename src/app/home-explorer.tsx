"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { ProjectSupport } from "@/components/project-support";
import { RegistryExplorer } from "@/components/registry-explorer";
import { buttonVariants } from "@/components/ui/button";
import type { Registry } from "@/lib/registry-types";
import { AssemblyModelLink } from "./institucije/skupstina/member-map";
import { newsPreview, stories, isPinned } from "@/lib/news";
import { timelineDate } from "@/lib/timeline-model";
import { useArchive, useList, useNewsPins } from "./vesti/use-news";
import { NewsRows } from "./vesti/news-story";

export function HomeExplorer({
  registry,
  initial,
}: {
  registry: Registry;
  initial: ReturnType<typeof newsPreview>;
}) {
  // Cloudflare serves the live feed. Next dev uses the bundled edition.
  const live = process.env.NODE_ENV === "production";
  const { archive, now } = useArchive(true, live, initial.latest, undefined);
  const pins = useNewsPins(now);
  const { latest, related } = useMemo(
    () => (archive ? newsPreview(archive) : initial),
    [archive, initial],
  );
  const recent = useMemo(() => stories(latest), [latest]);
  const pinned = useMemo(
    () =>
      pins.ids.length
        ? stories(archive ?? latest).filter((s) => isPinned(s, pins.ids))
        : [],
    [archive, latest, pins.ids],
  );
  const saved = useList("saved"),
    read = useList("read");
  const rowProps = {
    pins,
    related,
    read: read.values,
    saved: saved.values,
    save: saved.toggle,
    markRead: read.toggle,
  };
  return (
    <>
      <RegistryExplorer
        registry={registry}
        headerAction={
          <div className="flex flex-wrap gap-2">
            <AssemblyModelLink variant="outline" />
            <ProjectSupport labeled />
          </div>
        }
      />

      <section
        data-nosnippet=""
        className="workspace news-preview"
        aria-labelledby="vesti-naslov"
      >
        <header className="explorer-header">
          <h2 id="vesti-naslov">Најновије вести</h2>
          <Link href="/vesti" className={buttonVariants()}>
            Све вести <ArrowRight aria-hidden="true" />
          </Link>
        </header>
        <div className="timeline-month">
          {pins.error && <p role="alert">{pins.error}</p>}
          {pinned.length > 0 && (
            <section className="timeline-day">
              <h2>Закачене вести</h2>
              <NewsRows reports={pinned} ranked {...rowProps} />
            </section>
          )}
          {Object.entries(
            Object.groupBy(
              recent
                .filter((s) => !isPinned(s, pins.ids))
                .slice(0, Math.max(0, 10 - pinned.length)),
              (s) => s.date,
            ),
          ).map(([date, reports]) => (
            <section className="timeline-day" key={date}>
              <h2>
                <time dateTime={date}>{timelineDate(date)}</time>
              </h2>
              <NewsRows reports={reports!} {...rowProps} />
            </section>
          ))}
        </div>
      </section>
    </>
  );
}
