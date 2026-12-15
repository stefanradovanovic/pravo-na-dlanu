import { siteMetadata } from "@/lib/social-metadata";
import { timelineMonths } from "@/lib/political-timeline";

import { TimelineArchive } from "./timeline-archive";

export const metadata = {
  ...siteMetadata("/vesti"),
  title: "Вести",
  description:
    "Политички догађаји у Србији по датумима, са извештајима са терена, временом објаве и изворима.",
};

export default function TimelinePage() {
  return <TimelineArchive month={timelineMonths[0]} />;
}
