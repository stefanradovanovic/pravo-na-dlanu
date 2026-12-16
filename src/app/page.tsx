import { getRegistry } from "@/lib/registry";
import { latestReports } from "@/lib/news";
import { timeline } from "@/lib/political-timeline";
import { siteMetadata } from "@/lib/social-metadata";
import { HomeExplorer } from "./home-explorer";
import "./vesti/timeline.css";

export const metadata = siteMetadata("/");

export default function Home() {
  return (
    <main id="main">
      <HomeExplorer
        registry={getRegistry()}
        initial={latestReports(timeline, 10)}
      />
    </main>
  );
}
