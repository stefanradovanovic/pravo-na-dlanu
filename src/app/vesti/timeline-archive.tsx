import { PageHeading } from "@/components/page-heading";
import {
  timeline,
  timelineMonths,
  type TimelineMonth,
} from "@/lib/political-timeline";
import { timelineView } from "@/lib/timeline-view";
import { LiveArchive } from "./live-archive";
import "./timeline.css";

export function TimelineArchive({ month }: { month?: TimelineMonth }) {
  const { items, html } = timelineView(timeline, month?.month ?? "stampa")!;
  return (
    <main id="main" className="workspace timeline-page">
      <PageHeading
        title="Вести"
        description="Изабрани догађаји у Србији. Време објаве је приказано по српском времену."
      />
      <LiveArchive
        items={items}
        html={html}
        root={month === timelineMonths[0]}
      />
    </main>
  );
}
