"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SeatViewSelection } from "./seat-view";

import {
  assemblyPath,
  liveAssemblyHref,
  modelsCatalogHref,
} from "@/lib/assembly-site";
import {
  assemblyRoomFromHash,
  centralHallHash,
  chamberHash,
  deputyHashPrefix,
  presidentsOfficeHash,
  seatHashPrefix,
} from "@/lib/assembly-navigation";

export function isHallView(seat: SeatViewSelection) {
  return seat.location === "hall" || seat.location === "hall-entrance";
}

export function isOfficeView(seat: SeatViewSelection) {
  return seat.location === "office" || seat.location === "office-entrance";
}

function roomForView(seat: SeatViewSelection) {
  return isHallView(seat) ? "hall" : isOfficeView(seat) ? "office" : "chamber";
}

function currentRoom() {
  if (window.location.pathname !== assemblyPath) return null;
  return assemblyRoomFromHash(window.location.hash) ?? "chamber";
}

export function useChamberView(
  getDefaultSeat: (hash?: string) => SeatViewSelection | null,
  getDeputySeat: (memberId: string) => SeatViewSelection | null,
) {
  const [view, setView] = useState<SeatViewSelection | null>(null);
  const active = useRef<SeatViewSelection>(null);
  const remembered = useRef<SeatViewSelection>(null);

  const visit = useCallback((seat: SeatViewSelection) => {
    active.current = seat;
    if (roomForView(seat) === "chamber")
      remembered.current = { ...seat, location: undefined };
    setView(seat);
  }, []);

  const dismiss = useCallback(() => {
    const seat = active.current;
    if (!seat) return;
    active.current = null;
    setView(null);
    requestAnimationFrame(() => {
      if (!active.current) seat.trigger.focus({ preventScroll: true });
    });
  }, []);

  const open = useCallback(
    (seat: SeatViewSelection, { linkToSeat = false } = {}) => {
      const room = currentRoom();
      const destination = roomForView(seat);
      const hash =
        destination === "hall"
          ? centralHallHash
          : destination === "office"
            ? presidentsOfficeHash
            : linkToSeat && seat.memberId
              ? deputyHashPrefix + seat.memberId
              : chamberHash;
      const nextUrl =
        assemblyPath + (room ? window.location.search : "") + hash;
      if (window.location.hash !== hash) {
        window.history.replaceState(window.history.state, "", nextUrl);
      }
      visit(seat);
    },
    [visit],
  );

  function close() {
    window.location.replace(modelsCatalogHref);
  }

  useEffect(() => {
    function sync() {
      const { hash, search } = window.location;
      if (hash === "#mapa-poslanika" || hash.startsWith("#poslanik-")) {
        window.location.replace(liveAssemblyHref() + search + hash);
        return;
      }
      const room = currentRoom();
      if (!room) {
        dismiss();
        return;
      }
      if (window.location.hash.startsWith(seatHashPrefix)) {
        const seat = getDefaultSeat(window.location.hash);
        if (seat) visit(seat);
        return;
      }
      if (window.location.hash.startsWith(deputyHashPrefix)) {
        const id = window.location.hash.slice(deputyHashPrefix.length);
        if (
          active.current?.memberId === id &&
          roomForView(active.current) === "chamber"
        )
          return;
        const seat = getDeputySeat(id);
        if (seat) visit(seat);
        else {
          const fallback = `#poslanik-${id}`;
          window.location.replace(liveAssemblyHref(fallback));
        }
        return;
      }
      if (active.current && roomForView(active.current) === room) return;
      if (room === "office") {
        const seat = getDefaultSeat();
        if (seat) visit({ ...seat, location: "office" });
        return;
      }
      if (room === "hall") {
        const seat = getDefaultSeat();
        if (seat)
          visit({
            ...seat,
            location: "hall",
            trigger:
              document.querySelector<HTMLElement>(
                "[data-assembly-hall-entry]",
              ) ?? seat.trigger,
          });
        return;
      }
      const previous = remembered.current;
      const seat = previous?.trigger.isConnected
        ? { ...previous, animateEntry: false }
        : getDefaultSeat();
      if (seat) visit(seat);
    }
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, [dismiss, getDefaultSeat, getDeputySeat, visit]);

  return { view, open, close };
}
