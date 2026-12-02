import { notFound } from "next/navigation";
import { timelineMonths, timelinePath } from "@/lib/political-timeline";
import { siteMetadata } from "@/lib/social-metadata";
import { LegacyNewsRedirect } from "../legacy-news-redirect";

type Props = { params: Promise<{ path?: string[] }> };
export const dynamicParams = false;

export function generateStaticParams() {
  return [
    { path: [] },
    { path: ["stampa"] },
    ...timelineMonths.map(({ month }) => ({ path: [month] })),
  ];
}

async function destination(params: Props["params"]) {
  const { path = [] } = await params;
  if (path.length === 0) return "/vesti";
  if (path.length !== 1) notFound();
  if (path[0] === "stampa") return "/vesti/stampa";

  const month = timelineMonths.find((item) => item.month === path[0]);
  return month ? timelinePath(month) : notFound();
}

export async function generateMetadata({ params }: Props) {
  return {
    ...siteMetadata(await destination(params)),
    title: "Вести",
    robots: { index: false, follow: true },
  };
}

export default async function LegacyNewsPage({ params }: Props) {
  return <LegacyNewsRedirect href={await destination(params)} />;
}
