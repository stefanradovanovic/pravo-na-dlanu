"use client";

import { usePathname } from "next/navigation";
import { AnalyticsPreferences } from "./analytics-preferences";

export function SiteAnalytics() {
  return <AnalyticsPreferences pathname={usePathname()} />;
}
