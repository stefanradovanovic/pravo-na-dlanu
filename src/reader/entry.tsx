import { hydrateRoot } from "react-dom/client";
import { ReaderControl, type ReaderControlProps } from "./controls";
import { BackToTop } from "@/components/back-to-top";
import { supportControls } from "@/reader/support-controls";
import { HeaderSearch } from "@/components/header-search";
import { SiteNavigationGroup } from "@/components/site-navigation-group";
import { siteNavigation } from "@/components/site-navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { AnalyticsPreferences } from "@/components/analytics-preferences";
import { startSitePresence } from "@/lib/site-presence";

startSitePresence();
const analytics = document.getElementById("site-analytics");
if (analytics) hydrateRoot(analytics, <AnalyticsPreferences />);

const topControl = document.getElementById("site-top-control");
if (topControl) hydrateRoot(topControl, <BackToTop />);

for (const [id, content] of Object.entries(supportControls)) {
  const shell = document.getElementById(id);
  if (shell) hydrateRoot(shell, content, { identifierPrefix: id });
}

const headerSearch = document.getElementById("site-header-search");
if (headerSearch) {
  hydrateRoot(headerSearch, <HeaderSearch />, {
    identifierPrefix: headerSearch.id,
  });
}

for (const item of siteNavigation) {
  if (!("group" in item)) continue;
  const id = `site-header-${item.group}`;
  const shell = document.getElementById(id);
  if (shell)
    hydrateRoot(shell, <SiteNavigationGroup group={item.group} />, {
      identifierPrefix: id,
    });
}

const themeToggle = document.getElementById("site-theme-toggle");
if (themeToggle) {
  hydrateRoot(themeToggle, <ThemeToggle />, {
    identifierPrefix: themeToggle.id,
  });
}

for (const container of document.querySelectorAll<HTMLElement>(
  "[data-reader-control]",
)) {
  const data = document.getElementById(`${container.id}-props`);
  if (!data?.textContent) throw new Error("Missing reader control data");
  const props: ReaderControlProps = JSON.parse(data.textContent);
  hydrateRoot(container, <ReaderControl {...props} />, {
    identifierPrefix: container.id,
  });
}

// PDF.js is loaded only for the documents which actually contain facsimiles.
const scan = document.querySelector<HTMLElement>("[data-reader-scan]");
if (scan) {
  const data = document.getElementById(`${scan.id}-props`);
  if (!data?.textContent) throw new Error("Missing facsimile data");
  const props = JSON.parse(data.textContent);
  void import("@/components/facsimile-reader").then(({ FacsimileReader }) => {
    hydrateRoot(scan, <FacsimileReader {...props} />, {
      identifierPrefix: scan.id,
    });
  });
}
