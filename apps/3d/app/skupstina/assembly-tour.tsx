"use client";

import { ArrowUpRight, RotateCcw } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { mountChamber } from "@/app/institucije/skupstina/chamber-scene";
import { fixturePoll, fixtureRows } from "./fixtures";

const liveAssembly = "https://pravonadlanu.com/institucije/skupstina";

const rooms = [
  {
    id: "chamber",
    name: "Велика сала",
    hash: "#sala-3d",
    action: "Оцените посланике",
  },
  {
    id: "hall",
    name: "Централни хол",
    hash: "#centralni-hol",
    action: "Гласајте у холу",
  },
  {
    id: "office",
    name: "Кабинет председника",
    hash: "#kabinet-predsednika",
    action: "Гласајте у кабинету",
  },
] as const;

type Room = (typeof rooms)[number];
type Chamber = ReturnType<typeof mountChamber>;

function subscribeToRoom(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function currentRoom() {
  return rooms.find(({ hash }) => hash === window.location.hash) ?? rooms[0];
}

function showRoom(chamber: Chamber, room: Room) {
  if (room.id === "hall") chamber.visitHall();
  else if (room.id === "office") chamber.visitOffice();
  else chamber.visit({ balcony: true }, false);
}

function setRoom(id: Room["id"]) {
  const room = rooms.find((item) => item.id === id);
  if (room) window.location.hash = room.hash;
}

const keyTurns = {
  ArrowLeft: [0.16, 0],
  ArrowRight: [-0.16, 0],
  ArrowUp: [0, 0.12],
  ArrowDown: [0, -0.12],
} as const;

export function AssemblyTour() {
  const room = useSyncExternalStore(
    subscribeToRoom,
    currentRoom,
    () => rooms[0],
  );
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">(
    "loading",
  );
  const canvas = useRef<HTMLCanvasElement>(null);
  const activity = useRef<HTMLDivElement>(null);
  const door = useRef<HTMLDivElement>(null);
  const officeDoor = useRef<HTMLDivElement>(null);
  const pollMarker = useRef<HTMLDivElement>(null);
  const chamber = useRef<Chamber | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const element = canvas.current;
    const markers = [
      activity.current,
      door.current,
      officeDoor.current,
      pollMarker.current,
    ] as const;
    const [layer, entrance, officeEntrance, vote] = markers;
    if (!element || !layer || !entrance || !officeEntrance || !vote) return;
    let active = true;

    function markUnavailable() {
      if (active) setStatus("unavailable");
    }

    element.addEventListener("webglcontextlost", markUnavailable);
    import("@/app/institucije/skupstina/chamber-scene")
      .then(({ mountChamber }) => {
        if (!active) return;
        const artwork = {
          brand: getComputedStyle(element).getPropertyValue("--brand").trim(),
          portraits: null,
          emblems: null,
        };

        const renderer = mountChamber(
          element,
          fixtureRows,
          [],
          artwork,
          layer,
          entrance,
          officeEntrance,
          vote,
          () => {},
          () => {},
          () => {},
          "3Д обилазак Народне скупштине",
          () => setRoom("chamber"),
          () => setRoom("hall"),
          () => setRoom(currentRoom().id === "office" ? "chamber" : "office"),
        );
        chamber.current = renderer;
        const hall = fixturePoll("hall");
        const office = fixturePoll("office");
        renderer.updateHallPoll(
          hall,
          Object.fromEntries(hall.options.map(({ id, votes }) => [id, votes])),
        );
        renderer.updateOfficePoll(
          office,
          Object.fromEntries(
            office.options.map(({ id, votes }) => [id, votes]),
          ),
        );
        setStatus("ready");
      })
      .catch(markUnavailable);

    return () => {
      active = false;
      element.removeEventListener("webglcontextlost", markUnavailable);
      chamber.current?.dispose();
      chamber.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    if (status === "ready" && chamber.current) showRoom(chamber.current, room);
  }, [room, status]);

  return (
    <>
      <nav className="tour-rooms" aria-label="Просторије Народне скупштине">
        {rooms.map((item) => (
          <a
            key={item.id}
            className={buttonVariants({
              variant: item.id === room.id ? "secondary" : "ghost",
            })}
            href={item.hash}
            aria-current={item.id === room.id ? "location" : undefined}
          >
            {item.name}
          </a>
        ))}
      </nav>

      <div
        className="tour-viewport"
        data-renderer={status}
        aria-busy={status === "loading"}
      >
        <canvas
          ref={canvas}
          className="tour-canvas"
          tabIndex={status === "ready" ? 0 : -1}
          aria-label={room.name + " у 3Д"}
          aria-describedby="tour-instructions"
          onKeyDown={(event) => {
            if (!Object.hasOwn(keyTurns, event.key) || !chamber.current) return;
            event.preventDefault();
            const [horizontal, vertical] =
              keyTurns[event.key as keyof typeof keyTurns];
            chamber.current.turn(horizontal, vertical);
          }}
          onPointerDown={(event) => {
            if (event.button !== 0 || status !== "ready" || pointer.current)
              return;
            event.currentTarget.setPointerCapture(event.pointerId);
            pointer.current = {
              id: event.pointerId,
              x: event.clientX,
              y: event.clientY,
            };
          }}
          onPointerMove={(event) => {
            const previous = pointer.current;
            if (previous?.id !== event.pointerId) return;
            chamber.current?.turn(
              (previous.x - event.clientX) * 0.006,
              (event.clientY - previous.y) * 0.006,
            );
            pointer.current = {
              id: previous.id,
              x: event.clientX,
              y: event.clientY,
            };
          }}
          onLostPointerCapture={(event) => {
            if (pointer.current?.id === event.pointerId) pointer.current = null;
          }}
        />
        <div className="tour-scene-overlays" aria-hidden="true">
          <div ref={activity} />
          <div ref={door} />
          <div ref={officeDoor} />
          <div ref={pollMarker} />
        </div>
        {status !== "ready" && (
          <p className="tour-status" role="status">
            {status === "loading"
              ? "Учитава се 3Д модел…"
              : "3Д модел није доступан у овом прегледачу."}
          </p>
        )}
      </div>

      <footer className="tour-actions">
        <div>
          <p id="tour-instructions">
            Превуците преко модела или користите тастере са стрелицама.
          </p>
          <p>Пробни приказ са примерима резултата.</p>
        </div>
        <div className="tour-room-actions">
          <Button
            variant="ghost"
            disabled={status !== "ready"}
            onClick={() => {
              if (chamber.current) showRoom(chamber.current, room);
            }}
          >
            <RotateCcw aria-hidden="true" />
            Вратите поглед
          </Button>
          <a className={buttonVariants()} href={liveAssembly + room.hash}>
            {room.action}
            <ArrowUpRight aria-hidden="true" />
          </a>
        </div>
      </footer>
    </>
  );
}
