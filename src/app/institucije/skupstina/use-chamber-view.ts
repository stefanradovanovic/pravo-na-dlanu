"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SeatViewSelection } from "./seat-view";

const assemblyPath = "/institucije/skupstina";
const chamberHash = "#sala-3d";
export const centralHallHash = "#centralni-hol";

export function isHallView(seat: SeatViewSelection) {
  return seat.location === "hall" || seat.location === "hall-entrance";
}

function currentRoom() {
  if (window.location.pathname !== assemblyPath) return null;
  if (window.location.hash === centralHallHash) return "hall";
  return window.location.hash === chamberHash ? "chamber" : null;
}

export function useChamberView(
  enabled: boolean,
  getDefaultSeat: () => SeatViewSelection | null,
) {
  const [view, setView] = useState<SeatViewSelection | null>(null);
  const active = useRef<SeatViewSelection>(null);
  const remembered = useRef<SeatViewSelection>(null);

  const visit = useCallback((seat: SeatViewSelection) => {
    active.current = seat;
    if (!isHallView(seat))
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
    (seat: SeatViewSelection) => {
      const room = currentRoom();
      const destination = isHallView(seat) ? "hall" : "chamber";
      const hash = destination === "hall" ? centralHallHash : chamberHash;
      if (!room) {
        window.history.pushState(
          { assemblyChamberEntry: true },
          "",
          assemblyPath + hash,
        );
      } else if (room !== destination) {
        // Moving between the rooms keeps the original return target.
        window.history.replaceState(
          window.history.state,
          "",
          assemblyPath + hash,
        );
      }
      visit(seat);
    },
    [visit],
  );

  function close() {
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
      const room = currentRoom();
      if (!room) {
        dismiss();
        return;
      }
      if (active.current && isHallView(active.current) === (room === "hall"))
        return;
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
  }, [dismiss, enabled, getDefaultSeat, visit]);

  return { view, open, close };
}
