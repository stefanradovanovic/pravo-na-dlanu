"use client";

import { Box, DoorOpen, Minus, Plus, RotateCcw, UserRound } from "lucide-react";
import Link from "next/link";
import { presidingIds, speakerId } from "@/lib/assembly-presidium";
import { assemblyPath } from "@/lib/assembly-site";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CardRatings } from "./card-ratings";
import { MemberRating } from "./member-rating";
import { PersonalRatingBoard } from "./personal-rating-board";
import { DeputyCardArt } from "./deputy-card-art";
import { balconyGuest, type DeputyCard } from "./deputy-card";
import { SeatView } from "./seat-view";
import { isHallView, isOfficeView, useChamberView } from "./use-chamber-view";
import type { ChamberSeat } from "./chamber-scene";
import "./member-map.css";

export type Member = {
  id: string;
  name: string;
  group: string;
  photoUrl?: string;
  occupation?: string;
  residence?: string;
  birthYear?: number;
  nominatingParty?: string;
  electoralList?: string;
};
export type Groups = Record<string, { name: string }>;

// Half of the Great Hall, mirrored across its central aisle. Measurements
// follow page 46 of the Assembly's floor plan, rotated toward the dais.
const radii = [170, 205, 242, 279, 315, 352, 388];
const sideBenches = [
  [10, -82, 6],
  [15, -98, 7],
  [20, -98, 7],
  [25, -98, 7],
  [32, -98, 8],
  [38, -98, 8],
  [-42, -98, 4],
];

// Tighten row spacing around the middle bench without changing its seat count.
const rowSpacing = 0.8;
const planRowRadii = radii.map((r) => radii[3] + (r - radii[3]) * rowSpacing);
const daisY = -131;
const chamber = { left: -457, top: -149, width: 914, height: 606 };
const minZoom = 1;
const maxZoom = 3;
const zoomStep = 0.5;
const mapTitle = "Распоред у Великој сали";
const seatingNote = "Распоред седења је приближан, без гаранције тачности.";
type SeatPosition = { x: number; y: number; rotation: number };

function benchRow(block: number, row: number) {
  const planRadius = radii[row];
  const radius = planRowRadii[row];
  if (block === 1) {
    const [start, end, count] = sideBenches[row];
    return Array.from({ length: count }, (_, index) => ({
      x: radius,
      rotation: -90,
      y: start + ((end - start) * index) / (count - 1),
    }));
  }

  const radians = Math.PI / 180;
  const start =
    block === 4 ? Math.asin(14 / radius) : (block === 3 ? 28 : 56) * radians;
  const end = (block === 4 ? 24 : block === 3 ? 52 : 79) * radians;
  const planStart = block === 4 ? Math.asin(14 / planRadius) : start;
  // The innermost bench in sectors 2 and 7 has three desks.
  const count =
    block === 2 && row === 0
      ? 3
      : Math.round(((end - planStart) * planRadius) / 19);
  return Array.from({ length: count }, (_, index) => {
    const angle = start + ((end - start) * (index + 0.5)) / count;
    return {
      x: radius * Math.sin(angle),
      y: radius * Math.cos(angle),
      rotation: -angle / radians,
    };
  });
}

function SeatRow({
  seats,
  onOpen,
}: {
  seats: SeatPosition[];
  onOpen?: (
    position: SeatPosition,
    trigger: SVGRectElement,
    animate: boolean,
  ) => void;
}) {
  return (
    <g>
      {seats.map((position, i) => {
        const { x, y, rotation } = position;
        const address = chamberAddress(position);
        return (
          <rect
            key={i}
            {...(onOpen &&
              address && {
                className: "assembly-empty-seat",
                role: "button",
                tabIndex: 0,
                "aria-label":
                  "bench" in address
                    ? `Поглед са седишта, председавајући сто, место ${address.bench + 6}`
                    : `Поглед са седишта, сектор ${address.sector + 1}, ред ${address.row + 1}, место ${address.index + 1}`,
                onClick: (event: React.MouseEvent<SVGRectElement>) =>
                  onOpen(position, event.currentTarget, true),
                onKeyDown: (event: React.KeyboardEvent<SVGRectElement>) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onOpen(position, event.currentTarget, false);
                  }
                },
              })}
            x="-7.5"
            y="-5.4"
            width="15"
            height="10.8"
            rx="2"
            transform={`translate(${x.toFixed(3)} ${y.toFixed(3)}) rotate(${rotation.toFixed(3)})`}
            fill="none"
            stroke="var(--muted-foreground)"
            strokeOpacity=".3"
            strokeWidth="1"
          />
        );
      })}
    </g>
  );
}

const sectors = Array.from({ length: 8 }, (_, index) => {
  const number = index + 1;
  const block = number <= 4 ? number : 9 - number;
  return {
    number,
    area: number <= 4 ? "174" : number === 5 ? "minority" : "175",
    rows: radii.map((_, row) =>
      benchRow(block, row).map((position) =>
        number > 4
          ? { ...position, x: -position.x, rotation: -position.rotation }
          : position,
      ),
    ),
  };
});

const rowCounts = sectors.map(({ rows }) => rows.map((row) => row.length));
const seatAddresses = new Map<SeatPosition, ChamberSeat>();
sectors.forEach(({ rows }, sector) =>
  rows.forEach((positions, row) =>
    positions.forEach((position, index) =>
      seatAddresses.set(position, { sector, row, index }),
    ),
  ),
);

const openingSessionPhoto =
  "https://www.parlament.gov.rs/upload/images/archive/photo/ostalo/14_saziv/17.11.2026.sednica2.JPG";
const oathPhotoSource = {
  url: "https://www.parlament.gov.rs/upload/images/archive/photo/ostalo/14_saziv/17.11.2026.sednica7.JPG",
  label: "Место на фотографији",
};
const oppositionPhotoSource = {
  url: "https://www.parlament.gov.rs/upload/images/archive/photo/ostalo/14_saziv/17.11.2026.sednica3.JPG",
  label: "Место на фотографији",
};
const oppositionGallerySource = {
  url: "https://www.blic.rs/vesti/politika/raspored-poslanika-u-skupstini-srbije-ko-sedi-u-prvim-redovima/hkv8xsz",
  label: "Фотографије распореда",
};
const november24FrontBenchesSource = {
  url: "https://www.youtube.com/watch?v=zm-BK3kiWUo&t=3407s",
  label: "Место на снимку",
};
const november24VucicBenchesSource = {
  url: "https://www.youtube.com/watch?v=zm-BK3kiWUo&t=3032s",
  label: "Место на снимку",
};
const november24SideBenchesSource = {
  url: "https://www.youtube.com/watch?v=zm-BK3kiWUo&t=3759s",
  label: "Место на снимку",
};
const mirkovicSpeechSource = {
  url: "https://www.youtube.com/watch?v=QxOLhJHQs-U&t=13955s",
  label: "Место на снимку",
};
const panticPiljaSpeechSource = {
  url: "https://www.youtube.com/watch?v=QxOLhJHQs-U&t=24750s",
  label: "Место на снимку",
};
const nedeljkovicSpeechSource = {
  url: "https://skupstina.live/sednica/s15-01-d4/govor/73",
  label: "Место на снимку",
};
const unoccupiedOppositionSeats = new Set([sectors[6].rows[0][1]]);

// Observations from the November 2026 opening session, located against the Great Hall plan.
// Rows start at the floor center. Seats follow the order generated by benchRow.
const observedSeats: [
  memberId: string,
  sector: number,
  row: number,
  seat: number,
  source?: { url: string; label: string },
][] = [
  ["1444", 1, 1, 6], // Тихомир Станић
  ["1437", 1, 2, 7], // Илија Срдановић
  ["1439", 2, 1, 3], // Жељко Хубач
  ["1476", 2, 3, 1, oathPhotoSource], // Сања Фриц
  ["1470", 2, 4, 4], // Александра Штимац
  ["1539", 2, 5, 3], // Слободан Бубњевић
  ["1460", 2, 7, 3], // Дејан Бодирога
  ["1558", 2, 7, 2], // Драган Јовановић
  ["1512", 3, 1, 1], // Јово Бакић
  // The same-day broadcast shows him speaking from the seat next to Бакић.
  // https://informer.rs/politika/vesti/1170801/jugoslav-gasic-studentska-lista
  ["1532", 3, 1, 2], // Југослав Гашић
  // Ђајић is in front of Шошкић in the 19 November broadcast.
  ["1494", 4, 2, 1, oathPhotoSource], // Зоран Ђајић
  [
    "1484",
    4,
    2,
    4,
    {
      url: "https://skupstina.live/sednica/s15-01-d3/govor/390",
      label: "Место на снимку",
    },
  ], // Феђа Димовић
  ["1463", 4, 3, 2, oathPhotoSource], // Дејан Шошкић
  // Both are in the front row. Their order is inferred from the rear view.
  ["324", 5, 1, 1, november24FrontBenchesSource], // Балинт Пастор
  ["1295", 5, 1, 3, november24FrontBenchesSource], // Усаме Зукорлић
  ["1002", 6, 1, 1, november24FrontBenchesSource], // Александар Шешељ
  ["1611", 6, 1, 2, nedeljkovicSpeechSource], // Марина Недељковић
  ["598", 6, 1, 3, november24FrontBenchesSource], // Маријан Ристичевић
  ["118", 6, 2, 5, nedeljkovicSpeechSource], // Вјерица Радета
  ["1029", 7, 1, 1, oppositionPhotoSource], // Миленко Јованов
  ["30", 7, 1, 3, oppositionPhotoSource], // Александар Вучић
  ["1326", 7, 2, 1, november24FrontBenchesSource], // Арно Гујон
  ["1034", 7, 2, 2, november24VucicBenchesSource], // Невена Ђурић Никитовић
  ["1190", 7, 2, 3, oppositionPhotoSource], // Ана Брнабић
  ["1016", 7, 2, 4, oppositionPhotoSource], // Милош Вучевић
  ["1618", 7, 3, 1, oppositionPhotoSource], // Владимир Балаћ
  ["1587", 7, 3, 2, oppositionPhotoSource], // Вукашин Вучићевић
  ["1023", 7, 3, 3, oppositionPhotoSource], // Оља Петровић
  ["1594", 7, 3, 4, oppositionPhotoSource], // Лука Лалошевић
  ["1586", 7, 3, 5, oppositionPhotoSource], // Милош Павловић
  // The 24 November broadcast also shows Кубуровић and Мацура here at 50:32:
  // https://www.youtube.com/watch?v=zm-BK3kiWUo&t=3032s
  ["1600", 7, 4, 3, oppositionPhotoSource], // Нина Кубуровић
  ["1205", 7, 4, 4, oppositionPhotoSource], // Никола Бокан
  ["1619", 7, 4, 5, oppositionPhotoSource], // Ања Ранковић
  ["1605", 7, 4, 6, oppositionPhotoSource], // Марија Станковић
  ["1602", 7, 5, 3, oppositionGallerySource], // Дина Вучинић
  ["1578", 7, 5, 4, oppositionGallerySource], // Јелена Ђукић Милинковић
  ["1196", 7, 5, 5, oppositionGallerySource], // Нада Мацура
  ["1598", 7, 5, 6, oppositionGallerySource], // Славица Сантрач
  ["1590", 7, 5, 7, oppositionGallerySource], // Урош Радуловић
  ["1057", 7, 6, 1, oppositionGallerySource], // Мирослав Кондић
  ["1606", 7, 6, 2, oppositionGallerySource], // Драгана Живковић Обрадовић
  ["1583", 7, 6, 3, oppositionGallerySource], // Милан Стојичић
  ["1610", 7, 6, 5, oppositionGallerySource], // Кристина Васиљковић
  ["1621", 7, 6, 6, oppositionGallerySource], // Предраг Момчиловић
  ["302", 8, 1, 1, november24SideBenchesSource], // Марина Рагуш
  ["1041", 8, 1, 2, mirkovicSpeechSource], // Александар Мирковић
  ["617", 8, 1, 3, panticPiljaSpeechSource], // Биљана Пантић Пиља
  ["757", 8, 1, 4, november24SideBenchesSource], // Владимир Ђукановић
  ["1324", 8, 1, 6, november24SideBenchesSource], // Никола Селаковић
  ["1038", 8, 2, 1, oppositionPhotoSource], // Данијела Николић
  ["1579", 8, 2, 2, november24SideBenchesSource], // Бранислав Лечић
  ["1058", 8, 2, 3, november24SideBenchesSource], // Угљеша Мрдић
  ["270", 8, 2, 4, november24SideBenchesSource], // Лидија Вукићевић
  ["1332", 8, 3, 1, oppositionPhotoSource], // Горан Ракић
  ["1102", 8, 3, 2, oppositionPhotoSource], // Марко Младеновић
];

const seatObservations = new Map(
  observedSeats.map(([id, sector, row, seat, source]) => [
    id,
    {
      position: sectors[sector - 1].rows[row - 1][seat - 1],
      source: source ?? {
        url: openingSessionPhoto,
        label: "Место на фотографији",
      },
    },
  ]),
);

// Officers elected on 19 November 2026. The display order is schematic.
const dais = Array.from({ length: 11 }, (_, i) => ({
  x: (i - 5) * 20,
  y: daisY,
  rotation: 0,
}));
function chamberAddress(position: SeatPosition) {
  const floor = seatAddresses.get(position);
  if (floor) return floor;
  const index = dais.indexOf(position);
  if (index >= 0) return { bench: index - Math.floor(dais.length / 2) };
}

const officeExitMemberId = "1487";
const officers = new Map(
  presidingIds.map((id, index) => [id, dais[index + 2]] as const),
);
function office(id: string) {
  if (id === speakerId) return "Председник Народне скупштине";
  if (officers.has(id)) return "Потпредседник Народне скупштине";
}

const minorityMembers = new Set([
  "1415",
  "1295",
  "863",
  "1625",
  "1626",
  "324",
  "1418",
]);
export function seatingArea(member: Member) {
  return minorityMembers.has(member.id) ? "minority" : member.group;
}

const colors: Record<string, string> = {
  "174": "var(--chart-1)",
  "175": "var(--chart-3)",
  minority: "var(--chart-2)",
};

// Sample the existing bench positions within each area. Use the full roster so
// that filtering the directory never moves a deputy to a different bench.
function placeMembers(members: Member[]) {
  const byArea = new Map<string, Member[]>();
  for (const member of members) {
    const area = seatingArea(member);
    const list = byArea.get(area);
    if (list) list.push(member);
    else byArea.set(area, [member]);
  }
  return Array.from(byArea, ([area, roster]) => {
    const reserved = new Set(
      roster.map(({ id }) => seatObservations.get(id)?.position),
    );
    const positions = sectors
      .filter((sector) => sector.area === area)
      .flatMap(({ rows }) => rows.flat())
      .filter(
        (position) =>
          !unoccupiedOppositionSeats.has(position) && !reserved.has(position),
      );
    const floorCount = roster.filter(
      ({ id }) => !officers.has(id) && !seatObservations.has(id),
    ).length;
    let floorIndex = 0;
    return {
      area,
      count: roster.length,
      dots: roster.map((member) => ({
        member,
        position:
          officers.get(member.id) ??
          seatObservations.get(member.id)?.position ??
          positions[
            Math.floor(((floorIndex++ + 0.5) * positions.length) / floorCount)
          ],
      })),
    };
  }).sort((a, b) => b.count - a.count);
}

function MemberPortrait({ member }: { member: Member }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="member-map-portrait">
      {!loaded && <UserRound aria-hidden="true" />}
      {member.photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- Serve the Assembly's small portrait thumbnails as static assets.
        <img
          src={`/assembly/portraits/${member.id}.jpg`}
          alt=""
          width={150}
          height={209}
          decoding="async"
          hidden={!loaded}
          onLoad={() => setLoaded(true)}
        />
      )}
    </div>
  );
}

function MemberCard({
  card,
  onVisit,
}: {
  card: DeputyCard;
  onVisit?: (trigger: HTMLButtonElement, animateEntry: boolean) => void;
}) {
  const portrait = <DeputyCardArt card={card} />;
  const className = "member-map-portrait member-map-trading-card";
  return onVisit ? (
    <button
      type="button"
      className={className}
      aria-label={`Поглед са седишта: ${card.name}`}
      onClick={(event) => onVisit(event.currentTarget, event.detail > 0)}
    >
      {portrait}
    </button>
  ) : (
    <div className={className}>{portrait}</div>
  );
}

export type OpenChamber = (trigger: HTMLElement, animateEntry: boolean) => void;

export function AssemblyChamberButton({
  onOpen,
  variant = "default",
}: {
  onOpen: OpenChamber;
  variant?: "default" | "outline";
}) {
  return (
    <Button
      size="sm"
      aria-haspopup="dialog"
      variant={variant}
      data-assembly-chamber-entry=""
      onClick={(event) => onOpen(event.currentTarget, event.detail > 0)}
    >
      <Box aria-hidden="true" /> Скупштина у 3Д
    </Button>
  );
}

export function MemberMap({
  members,
  groups,
  term,
  visible,
  selectedId,
  onSelect,
  headingLevel: Heading = "h2",
  enableSeatView = false,
  openChamberRef,
}: {
  members: Member[];
  groups: Groups;
  term: number;
  visible: Member[];
  selectedId: string;
  onSelect: (id: string) => void;
  headingLevel?: "h2" | "h3";
  enableSeatView?: boolean;
  openChamberRef?: Ref<OpenChamber>;
}) {
  const [hoveredId, setHoveredId] = useState("");
  const [focusedId, setFocusedId] = useState("");
  const [zoom, setZoom] = useState(minZoom);
  const zoomed = zoom > minZoom;
  const mapNote = enableSeatView
    ? seatingNote + " Изаберите седиште за поглед из првог лица."
    : seatingNote;
  const matching = new Set(visible.map((member) => member.id));
  const selected = visible.find((member) => member.id === selectedId);
  const mapRef = useRef<HTMLElement>(null);
  const selectionRef = useRef<HTMLDivElement>(null);
  const mapBodyRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const zoomCenter = useRef({ x: 0.5, y: 0.5 });

  const drag = useRef<{
    pointerId: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const dragged = useRef(false);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    if (zoom === minZoom) {
      drag.current = null;
      dragged.current = false;
      viewport.removeAttribute("data-dragging");
      return;
    }
    const { x, y } = zoomCenter.current;
    viewport.scrollTo({
      left: x * viewport.scrollWidth - viewport.clientWidth / 2,
      top: y * viewport.scrollHeight - viewport.clientHeight / 2,
      behavior: "instant",
    });
  }, [zoom]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!zoomed || !viewport) return;
    // A native fling can consume the next tap after a pointer-driven pan.
    function preventNativePan(event: TouchEvent) {
      if (dragged.current && event.touches.length === 1 && event.cancelable)
        event.preventDefault();
    }
    viewport.addEventListener("touchmove", preventNativePan, {
      passive: false,
    });
    return () => viewport.removeEventListener("touchmove", preventNativePan);
  }, [zoomed]);

  function resetView() {
    zoomCenter.current = { x: 0.5, y: 0.5 };
    setZoom(minZoom);
  }

  function finishDrag() {
    drag.current = null;
    viewportRef.current?.removeAttribute("data-dragging");
  }

  function rememberZoomCenter() {
    const viewport = viewportRef.current;
    if (viewport?.scrollWidth && viewport.scrollHeight) {
      zoomCenter.current = {
        x:
          (viewport.scrollLeft + viewport.clientWidth / 2) /
          viewport.scrollWidth,
        y:
          (viewport.scrollTop + viewport.clientHeight / 2) /
          viewport.scrollHeight,
      };
    }
  }

  function changeZoom(step: number) {
    const nextZoom = Math.max(minZoom, Math.min(maxZoom, zoom + step));
    if (nextZoom === minZoom) zoomCenter.current = { x: 0.5, y: 0.5 };
    else if (zoomed) rememberZoomCenter();
    setZoom(nextZoom);
  }

  const clearSelection = useCallback(() => {
    onSelect("");
    setFocusedId("");
    setHoveredId("");
  }, [onSelect]);

  const areas = useMemo(() => placeMembers(members), [members]);
  const occupants = useMemo(() => {
    const placed: DeputyCard[] = [];
    for (const { dots } of areas) {
      for (const { member, position } of dots) {
        if (!position) continue;
        const seat = chamberAddress(position);
        if (seat)
          placed.push({
            id: member.id,
            name: member.name,
            office: office(member.id),
            birthYear: member.birthYear,
            occupation: member.occupation,
            city: member.residence?.split(",", 1)[0].trim(),
            seat,
            affiliation:
              member.nominatingParty ||
              member.electoralList ||
              groups[member.group].name,
            affiliationType: member.nominatingParty
              ? "Странка предлагач"
              : member.electoralList
                ? "Изборна листа"
                : "Посланичка група",
          });
      }
    }
    return placed;
  }, [areas, groups]);
  const chamberOccupants = useMemo(
    () => [...occupants, balconyGuest],
    [occupants],
  );
  const speaker = occupants.find(({ id }) => id === speakerId);
  const getDefaultSeat = useCallback(() => {
    const map = mapRef.current;
    if (!map) return null;
    return {
      ...(speaker?.seat ?? { bench: 0 }),
      memberId: speaker?.id,
      trigger:
        map.querySelector<HTMLElement>("[data-assembly-chamber-entry]") ?? map,
      animateEntry: false,
    };
  }, [speaker]);
  const getDeputySeat = useCallback(
    (id: string) => {
      const deputy = occupants.find((card) => card.id === id);
      const map = mapRef.current;
      if (!deputy || !map) return null;
      const trigger = mapBodyRef.current?.querySelector<HTMLInputElement>(
        `.member-seat input[value="${CSS.escape(id)}"]:enabled`,
      );
      return {
        ...deputy.seat,
        memberId: id,
        trigger: trigger ?? map,
        animateEntry: false,
      };
    },
    [occupants],
  );
  const { view, open, close } = useChamberView(
    enableSeatView || Boolean(openChamberRef),
    getDefaultSeat,
    getDeputySeat,
  );

  useEffect(() => {
    if (!selected || view) return;
    function clearOnOutsideClick(event: MouseEvent) {
      if (!(event.target instanceof Element)) return;
      if (selectionRef.current?.contains(event.target)) return;
      if (
        event.detail &&
        dragged.current &&
        viewportRef.current?.contains(event.target)
      )
        return;
      if (
        event.target.closest(
          ".member-map-tools :is(button, a), [data-assembly-chamber-entry]",
        )
      )
        return;
      if (event.target.closest(".member-seat")?.querySelector("input:enabled"))
        return;
      clearSelection();
    }
    document.addEventListener("click", clearOnOutsideClick, true);
    return () =>
      document.removeEventListener("click", clearOnOutsideClick, true);
  }, [selected, clearSelection, view]);

  const openChamber = useCallback<OpenChamber>(
    (trigger, animateEntry) => {
      const deputy = occupants.find(({ id }) => id === selected?.id) ?? speaker;
      open({
        ...(deputy?.seat ?? { bench: 0 }),
        memberId: deputy?.id,
        trigger,
        animateEntry,
      });
    },
    [occupants, open, selected?.id, speaker],
  );
  useImperativeHandle(openChamberRef, () => openChamber, [openChamber]);
  const hovered = !view && visible.find((member) => member.id === hoveredId);
  const profileMember = hovered || selected;
  const previewing = Boolean(hovered && hovered.id !== selected?.id);
  const profileCard =
    (enableSeatView || previewing) &&
    occupants.find((card) => card.id === profileMember?.id);
  const assignedSeats = useMemo(
    () =>
      new Set(
        areas.flatMap(({ dots }) =>
          dots.flatMap(({ position }) =>
            position ? [position.x + "," + position.y] : [],
          ),
        ),
      ),
    [areas],
  );
  function openEmptySeat(
    position: SeatPosition,
    trigger: SVGRectElement,
    animateEntry: boolean,
  ) {
    const seat = chamberAddress(position);
    if (!seat) return;
    clearSelection();
    open({ ...seat, trigger, animateEntry });
  }
  function emptySeats(row: SeatPosition[]) {
    return row.filter(({ x, y }) => !assignedSeats.has(x + "," + y));
  }
  const city = profileMember?.residence?.split(",", 1)[0].trim();
  const description = profileMember
    ? [profileMember.occupation, city].filter(Boolean).join(" · ")
    : "";
  const previewId = [hoveredId, focusedId].find(
    (id) => id && id !== selected?.id && matching.has(id),
  );
  const names: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(groups).map(([id, group]) => [id, group.name]),
    ),
    minority: "Посланици са мањинских листа",
    "173": "Остали посланици без групе — положај непотврђен",
  };
  function memberSeat(member: Member, area: string, position?: SeatPosition) {
    const address = enableSeatView && position && chamberAddress(position);
    return (
      <label
        key={member.id}
        className="member-seat"
        data-side={position && (position.x < 0 ? "left" : "right")}
        data-preview={previewId === member.id || undefined}
        data-tip-below={(position && position.y < -25) || undefined}
        onPointerEnter={(event) => {
          if (event.pointerType !== "touch" && matching.has(member.id))
            setHoveredId(member.id);
        }}
        onPointerLeave={() => setHoveredId("")}
        onFocus={(event) => {
          if (event.target.matches(":focus-visible")) setFocusedId(member.id);
        }}
        onBlur={() => setFocusedId("")}
        style={
          {
            "--seat-color": colors[area] ?? "var(--chart-4)",
            ...(position && {
              "--seat-rotation": `${position.rotation.toFixed(3)}deg`,
              left: `${(((position.x - chamber.left) / chamber.width) * 100).toFixed(3)}%`,
              top: `${(((position.y - chamber.top) / chamber.height) * 100).toFixed(3)}%`,
            }),
          } as CSSProperties
        }
      >
        <input
          type="radio"
          className="sr-only"
          name="assembly-seat"
          aria-label={[member.name, office(member.id)]
            .filter(Boolean)
            .join(", ")}
          value={member.id}
          disabled={!matching.has(member.id)}
          checked={selected?.id === member.id}
          onChange={() => onSelect(member.id)}
          aria-describedby={address ? "seat-note" : undefined}
          onClick={
            address
              ? (event) => {
                  setHoveredId("");
                  open({
                    ...address,
                    memberId: member.id,
                    trigger: event.currentTarget,
                    animateEntry: event.detail > 0,
                  });
                }
              : undefined
          }
          onKeyDown={
            address
              ? (event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.currentTarget.click();
                  }
                }
              : undefined
          }
        />
        <span aria-hidden="true" />
        {previewId === member.id && (
          <small aria-hidden="true">
            {member.name}
            {office(member.id) && (
              <>
                <br />
                {office(member.id)}
              </>
            )}
          </small>
        )}
      </label>
    );
  }
  const mapBody = (
    <div className="member-map-body" ref={mapBodyRef}>
      <div
        className="member-map-chamber"
        data-nosnippet=""
        data-zoomed={zoomed || undefined}
        style={
          {
            "--chamber-aspect-ratio": chamber.width / chamber.height,
            "--dais-center-offset": `${((daisY - chamber.top) / chamber.width) * 100}cqw`,
          } as CSSProperties
        }
      >
        <div
          className="member-map-viewport"
          data-pannable={zoomed ? "" : undefined}
          ref={viewportRef}
          onPointerDownCapture={(event) => {
            if (!zoomed || !event.isPrimary || event.button !== 0) return;
            dragged.current = false;
            const viewport = event.currentTarget;
            (event.target as Element).setPointerCapture(event.pointerId);
            drag.current = {
              pointerId: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              left: viewport.scrollLeft,
              top: viewport.scrollTop,
            };
          }}
          onPointerMove={(event) => {
            const start = drag.current;
            if (!start || start.pointerId !== event.pointerId) return;
            const dx = event.clientX - start.x;
            const dy = event.clientY - start.y;
            if (!dragged.current) {
              if (Math.hypot(dx, dy) < 4) return;
              dragged.current = true;
              event.currentTarget.dataset.dragging = "";
              setHoveredId("");
            }
            event.currentTarget.scrollTo(start.left - dx, start.top - dy);
          }}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
          onClickCapture={(event) => {
            if (event.detail && dragged.current) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        >
          <div className="member-map-stage" style={{ width: `${zoom * 100}%` }}>
            <div className="member-map-floor">
              <svg
                className="member-hemicycle"
                viewBox={`${chamber.left} ${chamber.top} ${chamber.width} ${chamber.height}`}
                role={enableSeatView ? "group" : "img"}
                aria-labelledby="chamber-title"
              >
                <title id="chamber-title">
                  {`Осам сектора Велике сале. Из публике гледано, „${names["174"]}“ је десно, ` +
                    "мањинске листе лево уз средишњи пролаз, а група Александар Вучић даље лево."}
                </title>
                <SeatRow
                  seats={emptySeats(dais)}
                  onOpen={enableSeatView ? openEmptySeat : undefined}
                />
                {sectors.map(({ number, rows }) => (
                  <g key={number} data-sector={number}>
                    {rows.map((row, index) => (
                      <SeatRow
                        key={index}
                        seats={emptySeats(row)}
                        onOpen={enableSeatView ? openEmptySeat : undefined}
                      />
                    ))}
                  </g>
                ))}
              </svg>
              {areas.flatMap(({ area, dots }) =>
                dots.map(
                  ({ member, position }) =>
                    position && memberSeat(member, area, position),
                ),
              )}
            </div>
          </div>
        </div>
        <div
          className="member-map-selection"
          ref={selectionRef}
          aria-live="polite"
          aria-atomic="true"
        >
          {profileMember && (
            <section
              className="member-map-profile leading-snug"
              data-hover-preview={previewing || undefined}
              aria-labelledby="member-map-profile-name"
            >
              {profileCard ? (
                <MemberCard
                  key={profileMember.id}
                  card={profileCard}
                  onVisit={
                    previewing
                      ? undefined
                      : (trigger, animateEntry) =>
                          open({
                            ...profileCard.seat,
                            memberId: profileCard.id,
                            trigger,
                            animateEntry,
                          })
                  }
                />
              ) : (
                <MemberPortrait key={profileMember.id} member={profileMember} />
              )}
              <div className="member-map-profile-copy">
                <strong id="member-map-profile-name">
                  {profileMember.name}
                </strong>
                {description && <p>{description}</p>}
                <p>
                  {[office(profileMember.id), groups[profileMember.group].name]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {!previewing && (
                <MemberRating
                  key={`${term}:${profileMember.id}`}
                  member={profileMember}
                  term={term}
                />
              )}
            </section>
          )}
        </div>
      </div>
      <div className="member-map-key">
        <ul aria-label="Број посланика по групама">
          {areas.map(({ area, count, dots }) => (
            <li key={area}>
              <span className="member-map-key-marker">
                {dots[0].position ? (
                  <i
                    aria-hidden="true"
                    style={{ backgroundColor: colors[area] ?? "var(--border)" }}
                  />
                ) : (
                  dots.map(({ member }) => memberSeat(member, area))
                )}
              </span>
              <span className="member-map-key-label">{names[area]}</span>
              <b>{count}</b>
            </li>
          ))}
        </ul>
      </div>
      {view && (
        <SeatView
          onVisit={(card, animateEntry) => {
            if (!isHallView(view) && card.id === view.memberId) return;
            const trigger = mapBodyRef.current?.querySelector<HTMLInputElement>(
              `.member-seat input[value="${CSS.escape(card.id)}"]`,
            );
            if (trigger && !trigger.disabled) onSelect(card.id);
            open({
              ...card.seat,
              memberId: card.id,
              trigger:
                enableSeatView && trigger && !trigger.disabled
                  ? trigger
                  : view.trigger,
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
          seat={view}
          rows={rowCounts}
          term={term}
          occupants={chamberOccupants}
          members={members}
          onClose={close}
        />
      )}
    </div>
  );

  const controls = (
    <div
      className="member-map-controls"
      role="group"
      aria-label="Контроле мапе"
    >
      <Button
        variant="outline"
        size="icon-xs"
        aria-label="Увећај мапу"
        disabled={zoom >= maxZoom}
        focusableWhenDisabled
        onClick={() => changeZoom(zoomStep)}
      >
        <Plus aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="icon-xs"
        aria-label="Умањи мапу"
        disabled={zoom <= minZoom}
        focusableWhenDisabled
        onClick={() => changeZoom(-zoomStep)}
      >
        <Minus aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="icon-xs"
        aria-label="Врати почетни приказ"
        title="Врати почетни приказ"
        onClick={resetView}
      >
        <RotateCcw aria-hidden="true" />
      </Button>
    </div>
  );

  return (
    <CardRatings term={term} members={members}>
      <section
        ref={mapRef}
        className="member-map"
        aria-labelledby="mapa-sastava"
        id="mapa-poslanika"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (
            event.key === "Escape" &&
            !view &&
            selected &&
            !event.defaultPrevented &&
            !(
              event.target instanceof Element &&
              event.target.closest(
                "[data-assembly-rating-dialog], [data-assembly-board-dialog]",
              )
            )
          ) {
            event.preventDefault();
            clearSelection();
          }
        }}
      >
        <div
          className="member-map-intro"
          data-seat-view={enableSeatView || undefined}
        >
          <header>
            <Heading id="mapa-sastava">{mapTitle}</Heading>
            <p id="seat-note">{mapNote}</p>
          </header>
          <div className="member-map-tools">
            <div className="member-map-actions">
              {enableSeatView && <AssemblyChamberButton onOpen={openChamber} />}
              {enableSeatView && (
                <Button
                  size="sm"
                  variant="outline"
                  data-assembly-hall-entry=""
                  onClick={(event) => {
                    const destination = getDefaultSeat();
                    if (destination)
                      open({
                        ...destination,
                        trigger: event.currentTarget,
                        location: "hall",
                      });
                  }}
                >
                  <DoorOpen aria-hidden="true" /> Централни хол
                </Button>
              )}
              <Link
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                  className: "assembly-rating-action",
                })}
                href={assemblyPath + "/rang-lista"}
              >
                Табела
              </Link>
              {enableSeatView && <PersonalRatingBoard members={members} />}
            </div>
            {controls}
          </div>
        </div>
        {mapBody}
      </section>
    </CardRatings>
  );
}
