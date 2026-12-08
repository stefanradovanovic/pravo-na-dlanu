"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Search, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Autocomplete, AutocompleteInput } from "@/components/ui/autocomplete";
import { normalizeSearch, searchLawTitles } from "@/lib/search";
import { assemblyViewOnly, mainSiteHref } from "@/lib/assembly-site";
import { featuredDocuments } from "@/lib/registry-types";
import { LawSuggestions, type LawSuggestion } from "./law-title-suggestions";

const searchFormId = "header-law-search";

let titleRequest: Promise<LawSuggestion[]> | undefined;

function loadTitles() {
  return (titleRequest ??= fetch("/law-titles.json")
    .then(async (response) => {
      if (!response.ok) throw new Error("Law titles unavailable");
      return (await response.json()) as LawSuggestion[];
    })
    .catch((error) => {
      titleRequest = undefined;
      throw error;
    }));
}

export function HeaderSearch() {
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const [titles, setTitles] = useState<LawSuggestion[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [animate, setAnimate] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const normalizedQuery = normalizeSearch(query);
  const matches =
    normalizedQuery.length >= 3
      ? searchLawTitles(titles, query)
      : expanded && !normalizedQuery
        ? featuredDocuments.flatMap(({ title }) => {
            const law = titles.find((candidate) => candidate.title === title);
            return law ? [law] : [];
          })
        : [];

  function closeSearch() {
    flushSync(() => {
      setExpanded(false);
      setSuggestionsOpen(false);
    });
    trigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!expanded) return;
    function dismissOutside(event: Event) {
      if (!(event.target instanceof Element)) return;
      if (
        form.current?.contains(event.target) ||
        event.target.closest(".header-search-suggestions")
      )
        return;
      setExpanded(false);
      setSuggestionsOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, [expanded]);

  return (
    <>
      <Button
        type="button"
        ref={trigger}
        size="icon-sm"
        variant="ghost"
        className="header-search-trigger"
        aria-label="Претражи прописе"
        aria-controls={searchFormId}
        aria-expanded={expanded}
        onClick={(event) => {
          // Focus within the tap so mobile browsers open the keyboard.
          flushSync(() => {
            setExpanded(true);
            setAnimate(event.detail > 0);
            setSuggestionsOpen(true);
          });
          input.current?.focus({ preventScroll: true });
        }}
      >
        <Search size={21} aria-hidden="true" />
      </Button>
      <noscript>
        <details className="header-search-fallback">
          <summary
            aria-label="Претражи прописе"
            aria-controls={searchFormId}
            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
          >
            <Search size={21} aria-hidden="true" />
          </summary>
        </details>
      </noscript>
      <form
        id={searchFormId}
        ref={form}
        className="header-search"
        data-expanded={expanded || undefined}
        data-animate={animate || undefined}
        action={mainSiteHref("/")}
        method="get"
        role="search"
        aria-label="Претрага из заглавља"
        onKeyDown={(event) => {
          if (
            expanded &&
            event.key === "Escape" &&
            (!suggestionsOpen || !matches.length)
          ) {
            event.preventDefault();
            closeSearch();
          }
        }}
      >
        {expanded && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="header-search-close"
            aria-label="Затвори претрагу"
            onClick={closeSearch}
          >
            <X size={18} aria-hidden="true" />
          </Button>
        )}
        <Autocomplete
          name="q"
          value={query}
          open={suggestionsOpen}
          onOpenChange={setSuggestionsOpen}
          openOnFocus={expanded}
          filter={false}
          onValueChange={(value, details) => {
            if (details.reason !== "item-press") setQuery(value);
          }}
        >
          <AutocompleteInput
            ref={input}
            aria-label="Претрага из заглавља"
            placeholder="Пронађи пропис…"
            type="search"
            enterKeyHint="search"
            onFocus={() => {
              if (!titles.length) void loadTitles().then(setTitles, () => {});
            }}
          />
          <LawSuggestions
            matches={
              assemblyViewOnly
                ? matches.map((law) => ({
                    ...law,
                    href: mainSiteHref(law.href),
                  }))
                : matches
            }
            contentProps={{
              align: "end",
              className: "header-search-suggestions",
            }}
          />
        </Autocomplete>
        <input type="hidden" name="view" value="list" />
        <Button
          type="submit"
          size="icon"
          variant="ghost"
          aria-label="Претражи прописе"
        >
          <Search size={18} aria-hidden="true" />
        </Button>
      </form>
    </>
  );
}
