import { siteMetadata } from "@/lib/social-metadata";
import { timelineMonths } from "@/lib/political-timeline";
import { LegacyDateLink } from "./legacy-date-link";
import { TimelineArchive } from "./timeline-archive";

export const metadata = {
  ...siteMetadata("/hronologija"),
  title: "Хронологија",
  description:
    "Политички догађаји у Србији по датумима, са извештајима са терена, временом објаве и изворима.",
};

export default function TimelinePage() {
  return (
    <>
      <LegacyDateLink />
      <TimelineArchive month={timelineMonths[0]} />
    </>
  );
}
