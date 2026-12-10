"use client";

import { useEffect } from "react";

const checkInterval = 60_000;
const idleBeforeReload = 10_000;
const lastReloadKey = "assembly-release-reload-at";
const inputEvents = ["pointerdown", "pointerup", "keydown"] as const;
const reloadBlockers = [
  "[data-release-refresh-blocked]",
  "[data-walking]",
  '[data-slot="dialog-content"]:is([data-open], [data-ending-style]):not([data-seat-view])',
].join(", ");

export function useReleaseRefresh() {
  useEffect(() => {
    const installed = process.env.NEXT_PUBLIC_ASSEMBLY_RELEASE;
    if (!installed || !window.matchMedia("(any-pointer: coarse)").matches)
      return;

    const lifetime = new AbortController();
    let checking = false;
    let lastInteraction = 0;

    function noteInteraction() {
      lastInteraction = Date.now();
    }

    function reloadWhenIdle() {
      const now = Date.now();
      if (
        document.hidden ||
        now - lastInteraction < idleBeforeReload ||
        document.querySelector(reloadBlockers)
      )
        return;

      try {
        if (now - Number(sessionStorage.getItem(lastReloadKey)) < checkInterval)
          return;
        // The deployment marker may reach the tab before the HTML does.
        sessionStorage.setItem(lastReloadKey, String(now));
      } catch {
        // Storage restrictions should not prevent the tab from updating.
      }
      window.location.reload();
    }

    async function check() {
      if (document.hidden || checking) return;
      checking = true;
      try {
        const response = await fetch("/assembly-release.json", {
          cache: "no-store",
          signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(8_000)]),
        });
        if (!response.ok) return;
        const { version } = await response.json();
        if (
          !lifetime.signal.aborted &&
          typeof version === "string" &&
          version &&
          version !== installed
        )
          reloadWhenIdle();
      } catch {
        // Retry on the next check if the device or deployment is unavailable.
      } finally {
        checking = false;
      }
    }

    for (const event of inputEvents)
      window.addEventListener(event, noteInteraction, true);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    window.addEventListener("online", check);
    const interval = window.setInterval(check, checkInterval);
    void check();

    return () => {
      lifetime.abort();
      window.clearInterval(interval);
      for (const event of inputEvents)
        window.removeEventListener(event, noteInteraction, true);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("online", check);
    };
  }, []);
}
