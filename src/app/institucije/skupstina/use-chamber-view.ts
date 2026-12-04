"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SeatViewSelection } from "./seat-view";

const assemblyPath = "/institucije/skupstina";
const chamberHash = "#sala-3d";

function hasChamberUrl() {
  return (
    window.location.pathname === assemblyPath &&
    window.location.hash === chamberHash
  );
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
    remembered.current = seat;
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
      // Keep the entry page mounted behind the chamber so Back can restore it.
      if (!hasChamberUrl()) {
        window.history.pushState(
          { assemblyChamberEntry: true },
          "",
          assemblyPath + chamberHash,
        );
      }
      visit(seat);
    },
    [visit],
  );

  function close() {
    if (hasChamberUrl()) {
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
      if (!hasChamberUrl()) {
        dismiss();
        return;
      }
      if (active.current) return;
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

  return { view, open, visit, close };
}
