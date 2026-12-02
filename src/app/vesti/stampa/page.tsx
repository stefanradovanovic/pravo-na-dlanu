import { siteMetadata } from "@/lib/social-metadata";
import { TimelineArchive } from "../timeline-archive";

export const metadata = {
  ...siteMetadata("/vesti/stampa"),
  title: "Све вести за штампу",
  description:
    "Све вести о политичким догађајима у Србији, са датумима и изворима у приказу за штампу.",
};

export default function PrintTimeline() {
  return <TimelineArchive />;
}
