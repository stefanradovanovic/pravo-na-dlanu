"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { normalizePersonName } from "@/lib/search";
import type { ChamberOccupant } from "./chamber-scene";

export function SeatSearch({
  occupants,
  onVisit,
  disabled,
}: {
  occupants: ChamberOccupant[];
  onVisit: (card: ChamberOccupant, animateEntry: boolean) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    function closeOutside(event: Event) {
      const target = event.target;
      if (
        target instanceof Node &&
        !trigger.current?.contains(target) &&
        !panel.current?.contains(target)
      )
        setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);

  function closeSearch() {
    setOpen(false);
    trigger.current?.focus();
  }
  const words = normalizePersonName(query).split(" ").filter(Boolean);
  const matches = words.length
    ? occupants
        .filter(({ name }) => {
          const normalized = normalizePersonName(name);
          return words.every((word) => normalized.includes(word));
        })
        .slice(0, 8)
    : [];

  return (
    <>
      <Button
        ref={trigger}
        size="sm"
        variant="outline"
        disabled={disabled}
        aria-label="Претрага"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          setQuery("");
          setOpen(!open);
        }}
      >
        <Search aria-hidden="true" />
        <span>Претрага</span>
      </Button>
      {open && (
        <div
          id={panelId}
          ref={panel}
          className="assembly-seat-search"
          onKeyDownCapture={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            closeSearch();
          }}
        >
          <Command
            query={query}
            onQueryChange={setQuery}
            filter={false}
            announcement={(change) =>
              change.type === "results"
                ? `Број предлога: ${change.count}.`
                : null
            }
            onAction={(value) => {
              const deputy = matches.find(({ id }) => id === value);
              if (!deputy) return;
              closeSearch();
              onVisit(deputy, true);
            }}
          >
            <CommandInput
              ref={input}
              aria-label="Име или презиме посланика"
              placeholder="Име или презиме"
              type="search"
              autoComplete="off"
            />
            <div
              className="assembly-seat-search-results"
              hidden={!words.length}
            >
              <CommandList>
                {matches.map(({ id, name }) => (
                  <CommandItem key={id} value={id}>
                    {name}
                  </CommandItem>
                ))}
              </CommandList>
              <CommandEmpty className="p-2">
                Нема посланика са тим именом.
              </CommandEmpty>
            </div>
          </Command>
        </div>
      )}
    </>
  );
}
