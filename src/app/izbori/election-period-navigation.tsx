import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";
import { ChevronRight, List } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { Election, ElectionEra } from "@/lib/elections-types";

export type ElectionEraWithYears = ElectionEra & {
  years: Map<number, Election[]>;
};

type NavigationProps = {
  eras: ElectionEraWithYears[];
  timelineRef: RefObject<HTMLDivElement | null>;
  typeStripRef: RefObject<HTMLDivElement | null>;
};

export function yearAtReadingPosition(
  timeline: HTMLElement,
  edge: number,
  rows = timeline.querySelectorAll<HTMLElement>("[data-year]"),
) {
  const bounds = timeline.getBoundingClientRect();
  if (!rows.length || bounds.top > edge || bounds.bottom <= edge) return;

  // The last year may be too short to reach the sticky tabs.
  if (
    window.scrollY + window.innerHeight >=
    document.documentElement.scrollHeight - 1
  ) {
    return rows[rows.length - 1];
  }
  let start = 0;
  let end = rows.length;
  while (start < end) {
    const middle = Math.floor((start + end) / 2);
    if (rows[middle].getBoundingClientRect().bottom <= edge) start = middle + 1;
    else end = middle;
  }
  return rows[start];
}

function revealYear(
  link: HTMLAnchorElement,
  list: HTMLElement,
  nav: HTMLElement,
) {
  for (const container of [list, nav]) {
    const item = link.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    if (item.top < bounds.top || item.bottom > bounds.bottom) {
      container.scrollTop +=
        item.top - bounds.top - (container.clientHeight - item.height) / 2;
    }
  }
}

export function ElectionPeriodNavigation({
  eras,
  timelineRef,
  typeStripRef,
}: NavigationProps) {
  const navigationRef = useRef<HTMLElement>(null);
  const [currentYear, setCurrentYear] = useState<number>();

  useEffect(() => {
    const nav = navigationRef.current;
    const timeline = timelineRef.current;
    const strip = typeStripRef.current;
    if (!nav || !timeline || !strip) return;

    const rows = timeline.querySelectorAll<HTMLElement>("[data-year]");
    let previous: HTMLElement | null | undefined = null;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (!nav.getClientRects().length) return;
      const row = yearAtReadingPosition(
        timeline,
        strip.getBoundingClientRect().bottom + 1,
        rows,
      );
      if (previous === row) return;
      previous = row;
      setCurrentYear(row ? Number(row.dataset.year) : undefined);
      if (!row) return;
      const link = nav.querySelector<HTMLAnchorElement>(`a[href="#${row.id}"]`);
      const period = link?.closest("details");
      const list = link?.closest("ul");
      if (!link || !period || !list) return;
      period.open = true;
      revealYear(link, list, nav);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(timeline);
    resize.observe(strip);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("hashchange", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", schedule);
    };
  }, [eras, timelineRef, typeStripRef]);

  return (
    <nav
      ref={navigationRef}
      aria-label="Историјски периоди"
      className="elections-era-navigation"
    >
      <p>Периоди</p>
      <PeriodList eras={eras} currentYear={currentYear} />
    </nav>
  );
}

export function ElectionPeriodDrawer({
  eras,
  timelineRef,
  typeStripRef,
}: NavigationProps) {
  const [open, setOpen] = useState(false);
  const [readingYear, setReadingYear] = useState<number>();
  const navigationRef = useRef<HTMLElement>(null);
  const destination = useRef<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 901px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [open]);

  function changeOpen(next: boolean) {
    if (next) {
      destination.current = null;
      const timeline = timelineRef.current;
      const strip = typeStripRef.current;
      const row =
        timeline &&
        strip &&
        yearAtReadingPosition(
          timeline,
          strip.getBoundingClientRect().bottom + 1,
        );
      setReadingYear(row ? Number(row.dataset.year) : undefined);
    }
    setOpen(next);
  }

  function followLink(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    destination.current = document.getElementById(
      event.currentTarget.hash.slice(1),
    );
    setOpen(false);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={changeOpen}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) return;
        const nav = navigationRef.current;
        const current = nav?.querySelector<HTMLAnchorElement>(
          'a[aria-current="location"]',
        );
        current?.scrollIntoView({ block: "nearest", behavior: "instant" });
      }}
    >
      <SheetTrigger
        ref={trigger}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        <List aria-hidden="true" /> Периоди
      </SheetTrigger>
      <SheetContent
        side="left"
        className="elections-period-sheet"
        initialFocus="content"
        finalFocus={() => destination.current ?? trigger.current}
      >
        <SheetTitle>Историјски периоди</SheetTitle>
        <nav
          ref={navigationRef}
          className="elections-era-navigation"
          aria-label="Историјски периоди"
        >
          <PeriodList
            eras={eras}
            currentYear={readingYear}
            onNavigate={followLink}
          />
        </nav>
      </SheetContent>
    </Sheet>
  );
}

function PeriodList({
  eras,
  currentYear,
  onNavigate,
}: {
  eras: ElectionEraWithYears[];
  currentYear?: number;
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <ul>
      {eras.map(({ id, title, period, years }, index) => (
        <li key={id}>
          <details
            name={onNavigate ? "mobile-election-periods" : "election-periods"}
            open={
              onNavigate && currentYear !== undefined
                ? years.has(currentYear)
                : index === 0
            }
          >
            <summary>
              <span>
                <strong>{title}</strong>
                <small>{period}</small>
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </summary>
            <ul className="elections-year-links">
              {onNavigate && (
                <li>
                  <a href={`#${id}`} onClick={onNavigate}>
                    Почетак периода
                  </a>
                </li>
              )}
              {Array.from(years.keys(), (year) => (
                <li key={year}>
                  <a
                    href={`#godina-${year}`}
                    onClick={onNavigate}
                    aria-current={year === currentYear ? "location" : undefined}
                  >
                    {year}.
                  </a>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}
