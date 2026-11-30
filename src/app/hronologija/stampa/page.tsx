import { siteMetadata } from "@/lib/social-metadata";
import { TimelineArchive } from "../timeline-archive";

export const metadata = {
  ...siteMetadata("/hronologija/stampa"),
  title: "Цела хронологија за штампу",
  description:
    "Комплетна политичка хронологија Србије са датумима, вестима и изворима у приказу за штампу.",
};

export default function PrintTimeline() {
  return <TimelineArchive />;
}
