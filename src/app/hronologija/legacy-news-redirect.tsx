"use client";

import { useEffect } from "react";

export function LegacyNewsRedirect({ href }: { href: string }) {
  useEffect(() => {
    window.location.replace(
      href + window.location.search + window.location.hash,
    );
  }, [href]);

  return (
    <main id="main" className="workspace">
      <a className="text-link" href={href}>
        Отворите вести →
      </a>
    </main>
  );
}
