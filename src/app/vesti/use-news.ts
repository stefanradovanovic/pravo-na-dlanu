import { useEffect, useState, useRef } from "react";
import { timelineSchema, type Timeline } from "@/lib/timeline-model";
import { newsConnection } from "./news-connection";
import { z } from "zod";
import { localClock } from "@/lib/news";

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
  function toggle(value: string) {
    const next = values.includes(value)
      ? values.filter((v) => v !== value)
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
const healthSchema = z.object({
  checked: z.number().int().positive(),
  editor: z.enum(["reviewed", "partial", "fallback", "idle"]),
  unavailable: z.number().int().nonnegative(),
});
const packetSchema = z.object({
  health: healthSchema.optional(),
  completed: z.number().int().nonnegative().nullish(),
  changed: z.number().int().nonnegative().optional(),
  patch: patchSchema.optional(),
  base: z.number().int().nonnegative().optional(),
});

export function useArchive(
  requested: boolean,
  latest: boolean,
  initial: Timeline,
  initialVersion: number | undefined,
  onLanding: (data: Timeline) => void,
) {
  const [full, setFull] = useState(false);
  const [archive, setArchive] = useState<Timeline>();
  const [now, setNow] = useState(() => localClock(new Date()));
  const [failed, setFailed] = useState(false);
  const [completed, setCompleted] = useState<number>();
  const [health, setHealth] = useState<z.infer<typeof healthSchema>>();
  const firstPacket = useRef(true);
  const edition = useRef(initialVersion ?? 0);
  const loadNow = requested && !full && !failed;
  useEffect(() => {
    const controller = new AbortController();
    let landing = 0;
    const stopLanding = () => {
      firstPacket.current = false;
      landing = 0;
    };
    for (const name of ["scroll", "pointerdown", "keydown", "visibilitychange"])
      document.addEventListener(name, stopLanding, {
        signal: controller.signal,
        passive: true,
      });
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
          if (
            landing &&
            edition.current >= landing &&
            !location.hash &&
            !window.scrollY &&
            !requested
          )
            onLanding(data);
          landing = 0;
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
      const {
        completed: stamp,
        health: report,
        changed,
        patch,
        base,
      } = packetSchema.parse(packet);
      if (report && report.checked <= Date.now() + 60000)
        setHealth((old) =>
          old && old.checked > report.checked ? old : report,
        );
      if (stamp && stamp <= Date.now())
        setCompleted((old) => Math.max(old ?? 0, stamp));
      const arriving = firstPacket.current;
      firstPacket.current = false;
      if (!changed || changed <= edition.current) return;
      if (arriving && !patch) landing = changed;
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
        // Keep the last confirmed time until the next successful check.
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
  }, [loadNow, latest, initial, onLanding, requested]);
  return {
    archive,
    full,
    now,
    failed,
    completed: health?.checked ?? completed,
    health,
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
