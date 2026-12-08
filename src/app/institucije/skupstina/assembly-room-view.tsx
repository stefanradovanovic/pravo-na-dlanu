"use client";

import type { ComponentProps } from "react";
import { SeatView, type SeatViewSelection } from "./seat-view";
import {
  isHallView,
  isOfficeView,
  type useChamberView,
} from "./use-chamber-view";

const officeExitMemberId = "1487";

export function AssemblyRoomView({
  view,
  open,
  close,
  getDefaultSeat,
  getDeputySeat,
  selectSeat,
  ...room
}: Pick<
  ComponentProps<typeof SeatView>,
  "rows" | "occupants" | "members" | "term"
> & {
  view: SeatViewSelection;
  open: ReturnType<typeof useChamberView>["open"];
  close: () => void;
  getDefaultSeat: () => SeatViewSelection | null;
  getDeputySeat: (id: string) => SeatViewSelection | null;
  selectSeat?: (id: string) => HTMLElement | undefined;
}) {
  return (
    <SeatView
      {...room}
      seat={view}
      onClose={close}
      onVisit={(card, animateEntry) => {
        if (!isHallView(view) && card.id === view.memberId) return;
        open({
          ...card.seat,
          memberId: card.id,
          trigger: selectSeat?.(card.id) ?? view.trigger,
          animateEntry: !isHallView(view) && animateEntry,
        });
      }}
      onHallExit={(arrival) => {
        if (!isHallView(view)) return;
        const destination = getDefaultSeat();
        if (destination)
          open({
            ...destination,
            trigger: view.trigger,
            location: arrival === "walk" ? "rear-entrance" : undefined,
          });
      }}
      onEnterHall={(arrival) => {
        if (isHallView(view)) return;
        open({
          ...view,
          location: arrival === "walk" ? "hall-entrance" : "hall",
          animateEntry: false,
        });
      }}
      onOfficeDoor={(arrival) => {
        if (isOfficeView(view) && arrival === "portal") {
          const seat = getDeputySeat(officeExitMemberId);
          if (seat) {
            open({ ...seat, trigger: view.trigger }, { linkToSeat: true });
            return;
          }
        }
        open({
          ...view,
          location: isOfficeView(view)
            ? "office-return"
            : arrival === "walk"
              ? "office-entrance"
              : "office",
          animateEntry: false,
        });
      }}
    />
  );
}
