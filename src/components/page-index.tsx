"use client";

import { useEffect, useRef, useState, useId } from "react";
import { ChevronRight, List } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
export type IndexLink = { id: string; label: string; href?: string };
export type IndexGroup = IndexLink & {
  detail?: string;
  children?: IndexLink[];
  overviewLabel?: string;
  initiallyOpen?: boolean;
};

type IndexProps = {
  items: IndexGroup[];
  title: string;
  label: string;
  contentId: string;
  barId: string;
  onJump?: (id: string) => void;
  jumpOnGroupOpen?: boolean;
};

function readingEdge(barId: string) {
  return (
    Math.max(
      document.getElementById(barId)?.getBoundingClientRect().bottom ?? 0,
      document.querySelector(".site-header")?.getBoundingClientRect().bottom ??
        0,
    ) + 1
  );
}
export function entryAtReadingPosition(
  timeline: HTMLElement,
  edge: number,
  rows = timeline.querySelectorAll<HTMLElement>("[data-index-entry]"),
) {
  const bounds = timeline.getBoundingClientRect();
  if (!rows.length || bounds.top > edge || bounds.bottom <= edge) return;

  // The last entry may be too short to reach the sticky tabs.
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

function revealLink(link: HTMLAnchorElement, nav: HTMLElement) {
  for (const container of [link.closest(".page-index-children"), nav]) {
    if (!container) continue;
    const item = link.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    if (item.top < bounds.top || item.bottom > bounds.bottom) {
      container.scrollTop +=
        item.top - bounds.top - (container.clientHeight - item.height) / 2;
    }
  }
}

export function PageIndex({
  items,
  title,
  label,
  contentId,
  barId,
  onJump,
  jumpOnGroupOpen,
}: IndexProps) {
  const navigationRef = useRef<HTMLElement>(null);
  const [currentId, setCurrentId] = useState<string>();
  useEffect(() => {
    const nav = navigationRef.current;
    const timeline = document.getElementById(contentId);
    if (!nav || !timeline) return;
    let rows = timeline.querySelectorAll<HTMLElement>("[data-index-entry]");
    let previous: HTMLElement | null | undefined = null;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (!nav.getClientRects().length) return;
      const row = entryAtReadingPosition(timeline, readingEdge(barId), rows);
      if (previous === row) return;
      previous = row;
      setCurrentId(row?.id);
      if (!row) return;
      const link = nav.querySelector<HTMLAnchorElement>(
        `a[href="#${CSS.escape(row.id)}"]`,
      );
      if (!link) return;
      const group = link.closest("details");
      if (group) group.open = true;
      revealLink(link, nav);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const resize = new ResizeObserver(() => {
      rows = timeline.querySelectorAll<HTMLElement>("[data-index-entry]");
      schedule();
    });
    resize.observe(timeline);
    const bar = document.getElementById(barId);
    if (bar) resize.observe(bar);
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
  }, [items, contentId, barId]);
  return (
    <nav
      ref={navigationRef}
      aria-label={label}
      className="page-index page-index-sidebar"
    >
      <p>{title}</p>
      <IndexList
        items={items}
        currentId={currentId}
        onJump={onJump}
        jumpOnGroupOpen={jumpOnGroupOpen}
      />
    </nav>
  );
}

export function PageIndexDrawer({
  items,
  title,
  label,
  contentId,
  barId,
  onJump,
}: IndexProps) {
  const [open, setOpen] = useState(false);
  const [readingId, setReadingId] = useState<string>();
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
      const content = document.getElementById(contentId);
      setReadingId(
        content
          ? entryAtReadingPosition(content, readingEdge(barId))?.id
          : undefined,
      );
    }
    setOpen(next);
  }

  function followLink(id: string) {
    onJump?.(id);
    destination.current = document.getElementById(id);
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
        <List aria-hidden="true" /> {title}
      </SheetTrigger>
      <SheetContent
        side="left"
        className="page-index-sheet"
        initialFocus="content"
        finalFocus={() => destination.current ?? trigger.current}
      >
        <SheetTitle>{label}</SheetTitle>
        <nav ref={navigationRef} className="page-index" aria-label={label}>
          <IndexList
            items={items}
            currentId={readingId}
            onJump={followLink}
            drawer
          />
        </nav>
      </SheetContent>
    </Sheet>
  );
}

function IndexList({
  items,
  currentId,
  onJump,
  drawer = false,
  jumpOnGroupOpen = false,
}: {
  items: IndexGroup[];
  currentId?: string;
  onJump?: (id: string) => void;
  drawer?: boolean;
  jumpOnGroupOpen?: boolean;
}) {
  const groupName = useId();
  function anchor({ id, label, href }: IndexLink) {
    return (
      <a
        href={href ?? `#${id}`}
        aria-current={currentId === id ? "location" : undefined}
        onClick={(event) => {
          if (!href && !(
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          ))
            onJump?.(id);
        }}
      >
        {label}
      </a>
    );
  }
  return (
    <ul>
      {items.map((item, index) => (
        <li key={item.id}>
          {item.children ? (
            <details
              name={groupName}
              open={
                drawer && currentId
                  ? item.children.some((link) => link.id === currentId)
                  : (item.initiallyOpen ?? index === 0)
              }
            >
              <summary
                onClick={
                  jumpOnGroupOpen
                    ? (event) => {
                        if (!event.currentTarget.closest("details")?.open) {
                          window.location.hash = item.id;
                        }
                      }
                    : undefined
                }
              >
                <span>
                  <strong>{item.label}</strong>
                  {item.detail && <small>{item.detail}</small>}
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </summary>
              <ul className="page-index-children">
                {drawer && item.overviewLabel && (
                  <li>{anchor({ id: item.id, label: item.overviewLabel })}</li>
                )}
                {item.children.map((link) => (
                  <li key={link.id}>{anchor(link)}</li>
                ))}
              </ul>
            </details>
          ) : (
            anchor(item)
          )}
        </li>
      ))}
    </ul>
  );
}
