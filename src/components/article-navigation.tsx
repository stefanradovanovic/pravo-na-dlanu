"use client";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import type { ArticleNavigationEntry } from "@/lib/article-navigation-entries";
import { articleBlocks, articlePassages } from "@/lib/article-sharing";
import { normalizeSearch } from "@/lib/search";

function navigationOffset(nav: HTMLElement) {
  const sidebar = nav.closest<HTMLElement>(".reader-sidebar") ?? nav;
  return getComputedStyle(sidebar).position === "sticky" &&
    window.innerWidth <= 800
    ? sidebar.offsetHeight + 12
    : 12;
}

export function ArticleNavigation({
  headings,
}: {
  headings: ArticleNavigationEntry[];
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const list = useRef<HTMLUListElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const selectedPosition = useRef<{ index: number; y: number } | null>(null);

  const number = normalizeSearch(query)
    .replace(/^clan\s*/, "")
    .replaceAll(" ", "");
  const visible = useMemo(
    () =>
      number
        ? headings.filter(
            (heading) =>
              normalizeSearch(heading.label.split(" (", 1)[0])
                .replace(/^clan\s*/u, "")
                .replaceAll(" ", "") === number,
          )
        : headings,
    [headings, number],
  );

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: Event) {
      const nav = navigation.current;
      if (nav && !event.composedPath().includes(nav)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => document.removeEventListener("pointerdown", dismissOutside, true);
  }, [open]);

  // Keep the long list stable while the current article changes.
  const links = useMemo(
    () =>
      visible.map((heading) => {
        const descriptionId = `toc-${heading.id}-caption`;
        return (
          <li key={heading.id}>
            <a
              href={`#${heading.id}`}
              aria-label={heading.label}
              aria-describedby={descriptionId}
              title={heading.subtitle}
            >
              <span>{heading.label}</span>
              <span id={descriptionId} className="toc-subtitle">
                {heading.subtitle}
              </span>
            </a>
          </li>
        );
      }),
    [visible],
  );

  useEffect(() => {
    const container = list.current;
    const heading = headings[active];
    if (!container || !heading) return;
    const link = document
      .getElementById(`toc-${heading.id}-caption`)
      ?.closest("a");
    if (!link) return;
    link.setAttribute("aria-current", "location");
    if (container.clientHeight) {
      const bounds = container.getBoundingClientRect();
      const item = link.getBoundingClientRect();
      if (item.top < bounds.top || item.bottom > bounds.bottom) {
        container.scrollTop +=
          item.top - bounds.top - container.clientHeight / 2 + item.height / 2;
      }
    }
    return () => link.removeAttribute("aria-current");
  }, [active, headings, open, visible]);

  useEffect(() => {
    const nav = navigation.current;
    const reader = nav?.closest<HTMLElement>(".full-document");
    if (!nav || !reader) return;
    const elements = headings.map((heading) =>
      document.getElementById(heading.id),
    );
    let frame = 0;
    // Read heading positions lazily and invalidate them when text reflows.
    const positions: number[] = [];
    let threshold = 0;
    const measure = () => {
      frame = 0;
      const y = window.scrollY;
      // Near the end, a short article cannot always reach the top of the viewport.
      // Keep the explicitly selected article until the reader scrolls away.
      const selected = selectedPosition.current;
      if (selected && Math.abs(y - selected.y) < 2) {
        setActive(selected.index);
        return;
      }
      selectedPosition.current = null;
      // Binary search keeps scrolling cheap even in laws with hundreds of articles.
      let low = 0;
      let high = elements.length - 1;
      while (low <= high) {
        const middle = Math.floor((low + high) / 2);
        const top = (positions[middle] ??=
          (elements[middle]?.getBoundingClientRect().top ?? Infinity) + y);
        if (top <= y + threshold) low = middle + 1;
        else high = middle - 1;
      }
      setActive(high);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    let highlighted: Element | undefined;
    const followHash = () => {
      highlighted?.removeAttribute("data-shared-passage");
      const hash = window.location.hash;
      const paragraph = hash.match(/-stav-([1-9]\d*)$/);
      const fragment = paragraph ? hash.slice(0, -paragraph[0].length) : hash;
      const index = headings.findIndex(
        (heading) => `#${heading.id}` === fragment,
      );
      if (index >= 0 && elements[index]) {
        const heading = elements[index];
        const number = Number(paragraph?.[1]);
        highlighted =
          paragraph &&
          articlePassages(heading)[number - 1]?.paragraph === number
            ? articleBlocks(heading)[number - 1]
            : undefined;
        highlighted?.setAttribute("data-shared-passage", "");
        (highlighted ?? heading).scrollIntoView({ block: "start" });
        selectedPosition.current = { index, y: window.scrollY };
        schedule();
      }
    };
    const resize = () => {
      positions.length = 0;
      // A reflow can move the selected article away without changing scrollY.
      const selected = selectedPosition.current;
      if (selected) {
        const target = highlighted ?? elements[selected.index];
        const bounds = target?.getBoundingClientRect();
        if (!bounds || bounds.bottom <= 0 || bounds.top >= window.innerHeight)
          selectedPosition.current = null;
      }
      const offset = navigationOffset(nav);
      threshold =
        (Number.parseFloat(
          getComputedStyle(document.documentElement).scrollPaddingTop,
        ) || 0) +
        offset +
        2;
      reader.style.setProperty("--reader-navigation-offset", `${offset}px`);
      schedule();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(nav);
    observer.observe(reader);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", resize);
    window.addEventListener("hashchange", followHash);
    frame = requestAnimationFrame(() => {
      frame = 0;
      resize();
      followHash();
    });
    return () => {
      highlighted?.removeAttribute("data-shared-passage");
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", resize);
      window.removeEventListener("hashchange", followHash);
      reader.style.removeProperty("--reader-navigation-offset");
    };
  }, [headings]);

  if (!headings.length) return null;
  function jump(id: string) {
    setOpen(false);
    setQuery("");
    requestAnimationFrame(() => {
      const nav = navigation.current;
      const target = document.getElementById(id);
      if (!nav || !target) return;
      nav
        .closest<HTMLElement>(".full-document")
        ?.style.setProperty(
          "--reader-navigation-offset",
          `${navigationOffset(nav)}px`,
        );
      target.scrollIntoView({ block: "start" });
      target.focus({ preventScroll: true });
      const index = headings.findIndex((heading) => heading.id === id);
      selectedPosition.current = { index, y: window.scrollY };
      setActive(index);
    });
  }
  function follow(event: MouseEvent<HTMLElement>, id: string) {
    if (
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    // Keep native fragment history and modified-click behavior.
    jump(id);
  }
  const previous = headings[active - 1];
  const next = headings[active + 1];
  return (
    <nav
      ref={navigation}
      className="article-navigation"
      aria-label="Садржај закона"
    >
      <div className="reading-controls">
        <span className="current-article" aria-label="Тренутни члан">
          {headings[active]?.label ?? "Почетак документа"}
        </span>
        <div
          className="reading-control-group"
          aria-label="Кретање по члановима"
        >
          {previous ? (
            <a
              className={buttonVariants({ variant: "ghost", size: "icon-xs" })}
              href={`#${previous.id}`}
              onClick={(event) => follow(event, previous.id)}
              aria-label="Претходни члан"
              title={`Претходни: ${previous.label}`}
            >
              <ArrowLeft />
            </a>
          ) : (
            <Button
              variant="ghost"
              size="icon-xs"
              disabled
              aria-label="Претходни члан"
            >
              <ArrowLeft />
            </Button>
          )}
          {next ? (
            <a
              className={buttonVariants({ variant: "ghost", size: "icon-xs" })}
              href={`#${next.id}`}
              onClick={(event) => follow(event, next.id)}
              aria-label="Следећи члан"
              title={`Следећи: ${next.label}`}
            >
              <ArrowRight />
            </a>
          ) : (
            <Button
              variant="ghost"
              size="icon-xs"
              disabled
              aria-label="Следећи члан"
            >
              <ArrowRight />
            </Button>
          )}
        </div>
      </div>
      <details
        className="article-contents"
        open={open}
        onToggle={(event) => {
          setOpen(event.currentTarget.open);
          if (!event.currentTarget.open) setQuery("");
        }}
      >
        <summary
          className="article-contents-toggle"
          role="button"
          aria-expanded={open}
        >
          <span>
            Садржај
            <span className="max-[800px]:sr-only"> закона · {headings.length}</span>
          </span>
          <ChevronDown size={16} aria-hidden="true" />
        </summary>
        <div className="article-contents-body">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (number && visible.length === 1) {
                window.location.hash = visible[0].id;
                jump(visible[0].id);
              }
            }}
          >
            <label htmlFor="article-number" className="max-[800px]:sr-only">
              Иди на члан
            </label>
            <Input
              id="article-number"
              placeholder="Број члана, нпр. 12 или 12а"
              value={query}
              onValueChange={setQuery}
              aria-describedby="article-jump-help"
            />
            <p id="article-jump-help" className="article-jump-help max-[800px]:sr-only">
              Унесите број и притисните Enter, или изаберите члан испод.
            </p>
          </form>
        </div>
      </details>
      <ul
        ref={list}
        onClick={(event) => {
          const link = (event.target as Element).closest("a");
          if (link) follow(event, link.hash.slice(1));
        }}
      >
        {links}
      </ul>
      {!visible.length && <p role="status">Нема члана са тим бројем.</p>}
    </nav>
  );
}
