"use client";

import { useEffect } from "react";
import { authorityMaps } from "@/lib/authority-maps";

export function LegacyMapFragment() {
  useEffect(() => {
    const { hash, search } = window.location;
    if (!hash) return;
    const provincial =
      hash === "#skupstina-ap-vojvodine" || hash === "#pokrajinska-vlada";
    const map = provincial ? authorityMaps.provincial : authorityMaps.local;
    window.location.replace(map.href + search + hash);
  }, []);
  return null;
}
