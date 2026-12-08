"use client";

import { useMemo, useRef, useState } from "react";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import { StandingsDialog } from "./rang-lista/standings-dialog";
import { AssemblyCardThumbnail } from "./assembly-card-thumbnail";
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

  const input = useRef<HTMLInputElement>(null);
  const directory = useMemo(() => {
    const collator = new Intl.Collator("sr-Cyrl");
    return occupants
      .map((card) => ({ ...card, normalized: normalizePersonName(card.name) }))
      .sort((a, b) => collator.compare(a.name, b.name));
  }, [occupants]);
  const words = normalizePersonName(query).split(" ").filter(Boolean);
  const matches = directory.filter(({ normalized }) =>
    words.every((word) => normalized.includes(word)),
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setQuery("");
      }}
    >
      <DialogTrigger
        render={<Button size="sm" variant="outline" disabled={disabled} />}
      >
        <Search aria-hidden="true" />
        <span>Претрага</span>
      </DialogTrigger>
      <StandingsDialog
        title="Претрага посланика"
        className="assembly-seat-search"
        initialFocus={() => input.current}
      >
        <Command
          className="assembly-ranking-content"
          onKeyDownCapture={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }}
          query={query}
          onQueryChange={setQuery}
          filter={false}
          announcement={(change) =>
            change.type === "results"
              ? "Број посланика: " + change.count + "."
              : null
          }
          onAction={(value) => {
            const deputy = occupants.find((card) => card.id === value);
            if (deputy) {
              setOpen(false);
              onVisit(deputy, true);
            }
          }}
        >
          <CommandInput
            ref={input}
            aria-label="Име или презиме посланика"
            placeholder="Име или презиме"
            type="search"
            autoComplete="off"
          />
          <CommandList className="assembly-seat-search-results">
            {matches.map((card) => (
              <CommandItem key={card.id} value={card.id}>
                <span className="assembly-ranking-person">
                  <AssemblyCardThumbnail card={card} />
                  <span className="text-link underline">{card.name}</span>
                </span>
              </CommandItem>
            ))}
          </CommandList>
          <CommandEmpty className="p-2">
            Нема посланика са тим именом.
          </CommandEmpty>
        </Command>
      </StandingsDialog>
    </Dialog>
  );
}
