"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { ProjectSupport } from "@/components/project-support";
import { RegistryExplorer } from "@/components/registry-explorer";
import { buttonVariants } from "@/components/ui/button";
import type { Registry } from "@/lib/registry-types";
import { AssemblyModelLink } from "./institucije/skupstina/member-map";
import { latestReports, stories, relatedById } from "@/lib/news";
import { timelineDate, type Timeline } from "@/lib/timeline-model";
import { useArchive, useList } from "./vesti/use-news";
import { NewsRows } from "./vesti/news-story";

export function HomeExplorer({
  registry,
  initial,
}: {
  registry: Registry;
  initial: Timeline;
}) {
  // Cloudflare serves the live feed. Next dev uses the bundled edition.
  const live = process.env.NODE_ENV === "production";
  const { archive } = useArchive(live, live, initial, undefined);
  const recent = useMemo(
    () => stories(archive ? latestReports(archive, 10) : initial),
    [archive, initial],
  );
  const related = useMemo(() => relatedById(recent), [recent]);
  const saved = useList("saved"),
    read = useList("read");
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
          {Object.entries(Object.groupBy(recent, (s) => s.date)).map(
            ([date, reports]) => (
              <section className="timeline-day" key={date}>
                <h2>
                  <time dateTime={date}>{timelineDate(date)}</time>
                </h2>
                <NewsRows
                  reports={reports!}
                  related={related}
                  read={read.values}
                  saved={saved.values}
                  save={saved.toggle}
                  markRead={read.toggle}
                />
              </section>
            ),
          )}
        </div>
      </section>
    </>
  );
}
