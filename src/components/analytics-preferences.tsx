"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  getAnalyticsChoice,
  saveAnalyticsChoice,
  subscribeAnalyticsChoice,
  trackPageView,
} from "@/lib/analytics";

export function AnalyticsPreferences({ pathname }: { pathname?: string }) {
  const choice = useSyncExternalStore(
    subscribeAnalyticsChoice,
    getAnalyticsChoice,
    () => undefined,
  );
  const [open, setOpen] = useState(false);
  const settings = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (choice !== "granted") return;
    if (document.title) {
      trackPageView();
      return;
    }
    // Next.js can commit the new route before its title is ready.
    function report() {
      observer.disconnect();
      window.clearTimeout(timeout);
      trackPageView();
    }
    const observer = new MutationObserver(() => {
      if (document.title) report();
    });
    const timeout = window.setTimeout(report, 1000);
    observer.observe(document.head, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
    };
  }, [choice, pathname]);

  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open]);

  if (choice === undefined) return null;

  function close() {
    settings.current?.focus({ preventScroll: true });
    setOpen(false);
  }

  return (
    <>
      <Button
        ref={settings}
        size="sm"
        variant="link"
        aria-expanded={open}
        aria-controls={open ? "analytics-preferences" : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        Подешавања аналитике
      </Button>
      {open && (
        <aside
          id="analytics-preferences"
          className="analytics-preferences"
          aria-labelledby="analytics-preferences-title"
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
        >
          <h2 id="analytics-preferences-title" ref={heading} tabIndex={-1}>
            Аналитика посета
          </h2>
          <p>
            Google Analytics колачићи нам помажу да видимо колико се странице
            читају. Аналитика је{" "}
            {choice === "granted" ? "укључена" : "искључена"}.
          </p>
          <div className="analytics-preferences-actions">
            <Button
              variant="outline"
              onClick={() => {
                saveAnalyticsChoice("denied");
                close();
              }}
            >
              Искључи
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                saveAnalyticsChoice("granted");
                close();
              }}
            >
              Укључи
            </Button>
          </div>
        </aside>
      )}
    </>
  );
}
