import { notFound } from "next/navigation";
import { timelineMonths, timelinePath } from "@/lib/political-timeline";
import { siteMetadata } from "@/lib/social-metadata";
import { TimelineArchive } from "../timeline-archive";

type Props = { params: Promise<{ month: string }> };
export const dynamicParams = false;

export function generateStaticParams() {
  return timelineMonths.slice(1).map(({ month }) => ({ month }));
}

async function selectedMonth(params: Props["params"]) {
  const { month } = await params;
  return timelineMonths.find((item) => item.month === month) ?? notFound();
}

export async function generateMetadata({ params }: Props) {
  const month = await selectedMonth(params);
  return {
    ...siteMetadata(timelinePath(month)),
    title: `Хронологија — ${month.label}`,
    description: `Политички догађаји у Србији по данима за ${month.label.toLowerCase()} Са временом објаве и изворима.`,
  };
}

export default async function ArchivePage({ params }: Props) {
  return <TimelineArchive month={await selectedMonth(params)} />;
}
