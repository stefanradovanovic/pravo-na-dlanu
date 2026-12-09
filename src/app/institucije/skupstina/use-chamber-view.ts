"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SeatViewSelection } from "./seat-view";

import {
  assemblyModelHref,
  assemblyPath,
  assemblyViewOnly,
  liveAssemblyHref,
  modelsCatalogHref,
} from "@/lib/assembly-site";
export const seatHashPrefix = "#sala-3d-mesto-";
const chamberHash = "#sala-3d";
const deputyHashPrefix = `${chamberHash}-poslanik-`;
export const centralHallHash = "#centralni-hol";
export const presidentsOfficeHash = "#kabinet-predsednika";

export function deputyCameraHref(memberId: string) {
  return (assemblyViewOnly ? assemblyPath : assemblyModelHref) + deputyHashPrefix + memberId;
}

export function modelDeputyCameraHref(memberId: string) {
  return assemblyModelHref + deputyHashPrefix + memberId;
}

export function liveDeputyCameraHref(memberId: string) {
  return liveAssemblyHref(deputyHashPrefix + memberId);
}

export function isHallView(seat: SeatViewSelection) {
  return seat.location === "hall" || seat.location === "hall-entrance";
}

export function isOfficeView(seat: SeatViewSelection) {
  return seat.location === "office" || seat.location === "office-entrance";
}

function roomForView(seat: SeatViewSelection) {
  return isHallView(seat) ? "hall" : isOfficeView(seat) ? "office" : "chamber";
}

export function assemblyRoomFromHash(hash: string) {
  if (hash === centralHallHash) return "hall";
  if (hash === presidentsOfficeHash) return "office";
  return hash === chamberHash || hash.startsWith(deputyHashPrefix) || hash.startsWith(seatHashPrefix)
    ? "chamber"
    : null;
}

function currentRoom() {
  if (window.location.pathname !== assemblyPath) return null;
  return (
    assemblyRoomFromHash(window.location.hash) ??
    (assemblyViewOnly ? "chamber" : null)
  );
}

export function useChamberView(
  enabled: boolean,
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

  const dismiss = useCallback((scrollToMap = false) => {
    const seat = active.current;
    if (!seat) return;
    active.current = null;
    setView(null);
    requestAnimationFrame(() => {
      if (!active.current) seat.trigger.focus({ preventScroll: !scrollToMap });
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
      if (!room) {
        window.history.pushState({ assemblyChamberEntry: true }, "", nextUrl);
      } else if (window.location.hash !== hash) {
        // Moving between the rooms keeps the original return target.
        window.history.replaceState(window.history.state, "", nextUrl);
      }
      visit(seat);
    },
    [visit],
  );

  function close() {
    if (assemblyViewOnly) {
      window.location.replace(modelsCatalogHref);
      return;
    }
    if (currentRoom()) {
      if (window.history.state?.assemblyChamberEntry === true) {
        window.history.back();
        return;
      }
      window.history.replaceState(null, "", assemblyPath + "#mapa-poslanika");
      dismiss(true);
    } else {
      dismiss();
    }
  }

  useEffect(() => {
    if (!enabled) return;
    function sync() {
      const {hash,search}=window.location;
      if(assemblyViewOnly && (hash==="#mapa-poslanika" || hash.startsWith("#poslanik-"))){
        window.location.replace(liveAssemblyHref()+search+hash);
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
          window.location.replace(
            assemblyViewOnly
              ? liveAssemblyHref(fallback)
              : assemblyPath + fallback,
          );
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
  }, [dismiss, enabled, getDefaultSeat, getDeputySeat, visit]);

  return { view, open, close };
}
