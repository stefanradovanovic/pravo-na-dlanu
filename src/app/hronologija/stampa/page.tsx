import { timelineMonths } from "@/lib/political-timeline";
import { siteMetadata } from "@/lib/social-metadata";
import { MonthReports, TimelineIntro } from "../timeline-archive";

export const metadata = {
  ...siteMetadata("/hronologija/stampa"),
  title: "Цела хронологија за штампу",
  description:
    "Комплетна политичка хронологија Србије са датумима, вестима и изворима у приказу за штампу.",
};

export default function PrintTimeline() {
  return (
    <main id="main" className="workspace timeline-page">
      <TimelineIntro />
      {timelineMonths.map((month) => (
        <MonthReports key={month.id} month={month} />
      ))}
    </main>
  );
}
