"use client";

import { useRef, useState } from "react";
import emojiData from "emojibase-data/en/compact.json";
import serbianData from "cldr-annotations-full/annotations/sr/annotations.json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeSearch } from "@/lib/search";

const annotations: Record<string, { tts?: string[]; default?: string[] }> =
  serbianData.annotations.annotations;
const batchSize = 60;
const describe = (emoji: string) =>
  annotations[emoji] ?? annotations[emoji.replaceAll("\uFE0F", "")];
const options = [...emojiData]
  .sort(
    (a, b) =>
      (a.order ?? Number.MAX_SAFE_INTEGER) -
      (b.order ?? Number.MAX_SAFE_INTEGER),
  )
  .flatMap((base) =>
    [base, ...(base.skins ?? [])].map((entry) => {
      const locale = describe(entry.unicode);
      const baseLocale = describe(base.unicode);
      const tones = [...entry.unicode.matchAll(/[\u{1F3FB}-\u{1F3FF}]/gu)]
        .map(([tone]) => describe(tone)?.tts?.[0])
        .filter(Boolean);
      const label =
        locale?.tts?.[0] ??
        [baseLocale?.tts?.[0] ?? `Емоџи ${entry.unicode}`, ...tones].join(", ");
      return {
        id: entry.hexcode,
        value: entry.unicode,
        label,
        terms: normalizeSearch(
          [
            label,
            entry.label,
            ...(base.tags ?? []),
            ...(baseLocale?.default ?? []),
            ...(locale?.default ?? []),
          ].join(" "),
        ),
      };
    }),
  );

export default function ChatEmojiPicker({
  onSelect,
}: {
  onSelect: (emoji: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [loadedCount, setLoadedCount] = useState(batchSize);
  const list = useRef<HTMLDivElement>(null);
  const text = query.trim();
  const needle = normalizeSearch(text);
  const matches = text
    ? options.filter(
        (option) =>
          option.value === text || (needle && option.terms.includes(needle)),
      )
    : options;

  return (
    <>
      <Input
        aria-label="Претражи емоџије"
        placeholder="Претражи емоџије"
        value={query}
        onValueChange={(value) => {
          setQuery(value);
          setLoadedCount(batchSize);
          if (list.current) list.current.scrollTop = 0;
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (matches[0]) onSelect(matches[0].value);
          }
        }}
      />
      {matches.length ? (
        <div
          ref={list}
          className="chat-emoji-grid"
          role="group"
          aria-label="Емоџији"
          tabIndex={0}
          onScroll={({ currentTarget }) => {
            const { scrollTop, scrollHeight, clientHeight } = currentTarget;
            if (
              loadedCount < matches.length &&
              scrollHeight - scrollTop <= 2 * clientHeight
            )
              setLoadedCount(loadedCount + batchSize);
          }}
        >
          {matches.slice(0, loadedCount).map(({ id, value, label }) => (
            <Button
              key={id}
              type="button"
              variant="ghost"
              size="icon"
              aria-label={label}
              title={label}
              onClick={() => onSelect(value)}
            >
              {value}
            </Button>
          ))}
        </div>
      ) : (
        <p role="status">Нема резултата.</p>
      )}
    </>
  );
}
