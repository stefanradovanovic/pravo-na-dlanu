"use client";

import { useCallback, useMemo, useRef } from "react";
import { AssemblyRoomView } from "./assembly-room-view";
import { CardRatings } from "@/app/institucije/skupstina/card-ratings";
import { balconyGuest } from "@/app/institucije/skupstina/deputy-card";
import {
  assemblyModelSeating,
  modelSeatFromHash,
  type Member,
  type Groups,
} from "@/app/institucije/skupstina/member-map";
import { useChamberView } from "./use-chamber-view";
import { useReleaseRefresh } from "./use-release-refresh";
import { speakerId } from "@/lib/assembly-presidium";
import { liveAssemblyHref, modelsCatalogHref } from "@/lib/assembly-site";

export function AssemblyModel({
  members,
  groups,
  term,
}: {
  members: Member[];
  groups: Groups;
  term: number;
}) {
  useReleaseRefresh();
  const stage = useRef<HTMLElement>(null);
  const { deputies, rows } = useMemo(
    () => assemblyModelSeating(members, groups),
    [members, groups],
  );
  const occupants = useMemo(() => [...deputies, balconyGuest], [deputies]);
  const getDeputySeat = useCallback(
    (id: string) => {
      const deputy = deputies.find((item) => item.id === id);
      const trigger = stage.current;
      return deputy && trigger
        ? { ...deputy.seat, memberId: id, trigger, animateEntry: false }
        : null;
    },
    [deputies],
  );
  const getDefaultSeat = useCallback(
    (hash?: string) => {
      const trigger = stage.current;
      if (!trigger) return null;
      const seat = hash && modelSeatFromHash(hash);
      if (seat) return { ...seat, trigger, animateEntry: false };
      return (
        getDeputySeat(speakerId) ?? { bench: 0, trigger, animateEntry: false }
      );
    },
    [getDeputySeat],
  );
  const { view, open, close } = useChamberView(
    getDefaultSeat,
    getDeputySeat,
  );

  return (
    <main id="main" className="institution-page" ref={stage} tabIndex={-1}>
      <h1>Народна скупштина у 3Д</h1>
      <p>
        <a className="text-link" href={modelsCatalogHref}>
          Сви 3Д модели
        </a>
        {" · "}
        <a className="text-link" href={liveAssemblyHref()}>
          Именик посланика
        </a>
      </p>
      {view && (
        <CardRatings term={term} members={members}>
          <AssemblyRoomView
            view={view}
            open={open}
            close={close}
            getDefaultSeat={getDefaultSeat}
            getDeputySeat={getDeputySeat}
            rows={rows}
            term={term}
            members={members}
            occupants={occupants}
          />
        </CardRatings>
      )}
    </main>
  );
}
