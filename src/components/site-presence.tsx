"use client";

import { useEffect } from "react";
import { startSitePresence } from "@/lib/site-presence";

export function SitePresence() {
  useEffect(startSitePresence, []);
  return null;
}
