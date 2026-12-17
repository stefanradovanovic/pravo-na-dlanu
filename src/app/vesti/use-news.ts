import { useEffect, useState, useRef } from "react";
import { timelineSchema, type Timeline } from "@/lib/timeline-model";
import { newsConnection } from "./news-connection";
import { z } from "zod";
import { toggleNewsPin, type NewsPins } from "@/lib/news-pins";
import { localClock, newsDay, type Story } from "@/lib/news";

const emptyPins: string[] = [];
const pinOrigin =
  process.env.NODE_ENV === "development" ? "http://127.0.0.1:8788" : "";
const editorUrl = pinOrigin + "/admin/news-pins";

export function useNewsPins(
  now: ReturnType<typeof localClock>,
  enabled = true,
) {
  const day = newsDay(now);
  const [editor, setEditor] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    async function check() {
      try {
        const response = await fetch(editorUrl, {
          cache: "no-store",
          redirect: "manual",
        });
        setEditor(response.ok && (await response.json()).editor === true);
      } catch {
        setEditor(false);
      }
    }
    void check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [enabled]);
  const [pins, setPins] = useState<NewsPins>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const url = pinOrigin + "/api/news-pins";
    async function update() {
      if (document.hidden) return;
      try {
        const response = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const data = await response.json();
        if (Array.isArray(data?.ids) && !controller.signal.aborted)
          setPins((previous) =>
            previous?.day === data.day &&
            previous?.ids.join() === data.ids.join()
              ? previous
              : data,
          );
      } catch {
        /* Retain the last known pins until the day changes. */
      }
    }
    void update();
    const timer = setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [enabled, day]);
  const ids = enabled && pins?.day === day ? pins.ids : emptyPins;
  async function toggle(story: Story) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setPins(await toggleNewsPin(editorUrl, story, { day, ids }));
    } catch {
      setError(
        "Измена није успела. Проверите пријаву на контролној табли и освежите страницу.",
      );
    } finally {
      setBusy(false);
    }
  }
  return {
    ids,
    toggle: editor && pins?.day === day ? toggle : undefined,
    error,
    busy,
    day,
  };
}

// Keep live delivery open for the midnight edition and its retries.
function publicationOpen(time: string) {
  return time >= "08:00" || time < "00:30";
}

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
  useEffect(() => {
    function update(event: StorageEvent) {
      if (event.key === "vesti:" + key || event.key === null)
        set(loadList(key));
    }
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [key]);
  function toggle(value: string, aliases: string[] = []) {
    const ids = new Set([value, ...aliases]);
    const next = values.some((v) => ids.has(v))
      ? values.filter((v) => !ids.has(v))
      : [...values, value];
    set(next);
    setTemporary(!storeList(key, next));
  }
  return { values, toggle, temporary };
}

const patchSchema = z.object({
  days: timelineSchema.or(z.strictObject({})),
  removed: z.array(z.iso.date()),
});
const packetSchema = z.object({
  changed: z.number().int().nonnegative().optional(),
  patch: patchSchema.optional(),
  base: z.number().int().nonnegative().optional(),
});

export function useArchive(
  requested: boolean,
  latest: boolean,
  initial: Timeline,
  initialVersion: number | undefined,
  initialMonth?: string,
) {
  const [full, setFull] = useState(false);
  const [archive, setArchive] = useState<Timeline>();
  const [now, setNow] = useState(() => localClock(new Date()));
  const [failed, setFailed] = useState(false);
  const edition = useRef(initialVersion ?? 0);
  // Until 06:00 on the first of a month, the news day spans two archives.
  const spansMonths =
    latest && initialMonth && newsDay(now).slice(0, 7) < initialMonth;
  const loadNow = (requested || !!spansMonths) && !full && !failed;
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    let missing = 0;
    async function refresh() {
      if (document.hidden || busy) return false;
      busy = true;
      const version = edition.current;
      try {
        const response = await fetch("/vesti/feed.json", {
          cache: "no-store",
          headers: {
            "X-Vesti-Min-Edition": String(Math.max(version, missing)),
          },
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        });
        if (!response.ok) throw new Error();
        const stamp = response.headers.get("X-Vesti-Edition");
        // A nearby KV replica can still hold the prior edition after a live update.
        if (
          stamp !== null &&
          Number(stamp) < Math.max(missing, edition.current)
        ) {
          next = Date.now() + 55000;
          return false;
        }
        const data = timelineSchema.parse(await response.json());
        if (!controller.signal.aborted && version === edition.current) {
          edition.current =
            stamp === null ? Math.max(edition.current, missing) : Number(stamp);
          missing = 0;
          setArchive(data);
          next = Date.now() + 3600000;
          setFull(true);
          setFailed(false);
          return true;
        }
        if (loadNow) next = Date.now() + 55000;
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        busy = false;
      }
    }
    let nextStatus = 0;

    function receive(packet: unknown) {
      if (controller.signal.aborted) return;
      const { changed, patch, base } = packetSchema.parse(packet);
      if (!changed || changed <= edition.current) return;
      if (
        patch &&
        !missing &&
        (base === undefined || base === edition.current)
      ) {
        edition.current = changed;
        setArchive((old) => {
          const updated = { ...(old ?? initial), ...patch.days };
          for (const date of patch.removed) delete updated[date];
          return updated;
        });
        setFailed(false);
        next = Date.now() + 3600000;
      } else {
        missing = Math.max(missing, changed);
        next = Date.now() + 55000;
        if (publicationOpen(localClock(new Date()).time)) void refresh();
      }
    }
    async function checkStatus() {
      if (
        document.hidden ||
        controller.signal.aborted ||
        !publicationOpen(localClock(new Date()).time) ||
        Date.now() < nextStatus
      )
        return;
      nextStatus = Date.now() + 295000;
      try {
        const response = await fetch("/vesti/status.json", {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10000),
          ]),
        });
        if (response.ok) receive(await response.json());
      } catch {
        // Keep the current edition until the next successful check.
      }
    }
    const connection = newsConnection(receive, () => void checkStatus());
    let next = Date.now() + (loadNow ? 0 : 3600000);
    function tick() {
      if (document.hidden) {
        connection.setActive(false);
        return;
      }
      const local = localClock(new Date());
      setNow(local);
      const open = publicationOpen(local.time);
      connection.setActive(latest && open);
      if (latest && open && connection.polling) void checkStatus();
      if (
        (loadNow || (open && (missing || (latest && connection.polling)))) &&
        Date.now() >= next
      ) {
        next = Date.now() + 3600000;
        void refresh();
      }
    }
    tick();
    const timer = setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      controller.abort();
      connection.setActive(false);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [loadNow, latest, initial]);
  return {
    archive,
    full,
    now,
    failed,
  };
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
