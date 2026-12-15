import { useEffect, useState } from "react";
import { timelineSchema, type Timeline } from "@/lib/timeline-model";
import { localClock } from "@/lib/news";

export function loadList(key: string) {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem("vesti:" + key) ?? "[]",
    );
    if (Array.isArray(value))
      return value.filter((v): v is string => typeof v === "string");
  } catch {}
  return [];
}
export function storeList(key: string, value: string[]) {
  try {
    localStorage.setItem("vesti:" + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function useList(key: string) {
  const [values, set] = useState(() => loadList(key));
  const [temporary, setTemporary] = useState(false);
  function toggle(value: string) {
    const next = values.includes(value)
      ? values.filter((v) => v !== value)
      : [...values, value];
    set(next);
    setTemporary(!storeList(key, next));
  }
  return { values, toggle, temporary };
}

export function useArchive(requested: boolean, latest: boolean) {
  const [archive, setArchive] = useState<Timeline>();
  const [now, setNow] = useState(() => localClock(new Date()));
  const [failed, setFailed] = useState(false);
  const [completed, setCompleted] = useState<number>();
  const loadNow = requested && !archive && !failed;
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const response = await fetch("/vesti/feed.json", {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        });
        if (!response.ok) throw new Error();
        const data = timelineSchema.parse(await response.json());
        if (!controller.signal.aborted) {
          setArchive(data);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        busy = false;
      }
    }
    let nextStatus = 0;
    let lastSeen = 0;
    async function checkStatus() {
      try {
        const response = await fetch("/vesti/status.json", {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10000),
          ]),
        });
        if (!response.ok) return;
        const { completed: stamp } = await response.json();
        if (
          controller.signal.aborted ||
          !Number.isSafeInteger(stamp) ||
          stamp <= lastSeen ||
          stamp > Date.now()
        )
          return;
        setCompleted((old) => Math.max(old ?? 0, stamp));
        if (lastSeen && !busy) {
          next = Date.now() + 3600000;
          void refresh();
        }
        lastSeen = stamp;
      } catch {
        // Preserve the last confirmed time when the status endpoint is unavailable.
      }
    }
    let next = Date.now() + (loadNow ? 0 : 3600000);
    function tick() {
      if (document.hidden) return;
      const local = localClock(new Date());
      setNow(local);
      if (
        latest &&
        Date.now() >= nextStatus &&
        (!nextStatus || local.time >= "08:00")
      ) {
        nextStatus = Date.now() + 300000;
        void checkStatus();
      }
      if ((loadNow || latest) && Date.now() >= next) {
        next = Date.now() + 3600000;
        void refresh();
      }
    }
    tick();
    const timer = setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [loadNow, latest]);
  return { archive, now, failed, completed };
}

export function useReadingMarker() {
  useEffect(() => {
    let active: Element | null = null;
    let frame = 0;
    function measure() {
      frame = 0;
      const bar = document.getElementById("izbor-datuma");
      const top = Math.max(
        bar?.getBoundingClientRect().bottom ?? 0,
        document.querySelector(".site-header")?.getBoundingClientRect()
          .bottom ?? 0,
      );
      const column = document
        .getElementById("hronologija")
        ?.getBoundingClientRect();
      if (!column) return;
      const row =
        document
          .elementFromPoint(
            column.left + column.width / 2,
            top + (window.innerHeight - top) * 0.33,
          )
          ?.closest(".timeline-event") ?? null;
      if (row === active) return;
      active?.removeAttribute("data-reading");
      row?.setAttribute("data-reading", "");
      active = row;
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(document.getElementById("hronologija")!);
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      window.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);
}
