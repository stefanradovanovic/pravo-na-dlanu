"use client";

import { useEffect } from "react";

// Bookmarks made before pagination put the month or date in the root page's hash.
export function LegacyDateLink() {
  useEffect(() => {
    function openArchivedMonth() {
      const hash = window.location.hash;
      const month =
        /^#(?:mesec-(\d{4}-\d{2})|(?:dan|vest)-(\d{4}-\d{2})-\d{2}(?:-[a-z0-9]+)?)$/.exec(
          hash,
        );
      if (!month || document.getElementById(hash.slice(1))) return;
      const path = `/vesti/${month[1] ?? month[2]}`;
      if (document.querySelector(`.page-index a[href="${path}"]`)) {
        window.location.replace(path + window.location.search + hash);
      }
    }
    openArchivedMonth();
    window.addEventListener("hashchange", openArchivedMonth);
    return () => window.removeEventListener("hashchange", openArchivedMonth);
  }, []);
  return null;
}
