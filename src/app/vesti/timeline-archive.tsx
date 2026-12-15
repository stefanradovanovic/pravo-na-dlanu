import { PageHeading } from "@/components/page-heading";
import { timeline, type TimelineMonth } from "@/lib/political-timeline";
import { timelineView } from "@/lib/timeline-view";
import { LiveArchive } from "./live-archive";
import "./timeline.css";

export function TimelineArchive({ month }: { month?: TimelineMonth }) {
  const { items, html, edition } = timelineView(
    timeline,
    month?.month ?? "stampa",
  )!;
  return (
    <main id="main" className="workspace timeline-page">
      <PageHeading
        title="Вести"
        description="Српско време · ≈ приближно време догађаја"
      />
      <LiveArchive items={items} html={html} edition={edition} />
    </main>
  );
}
