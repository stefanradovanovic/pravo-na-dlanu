"use client";
import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "./ui/button";

// A separate island keeps the source article server rendered.
export function ReaderSettings() {
  const [defaultSize, setDefaultSize] = useState(18);
  const [override, setSize] = useState<number | null>(null);
  const size = override ?? defaultSize;
  const minimum = defaultSize === 15 ? 15 : 16;
  useEffect(() => {
    const mobile = window.matchMedia("screen and (max-width: 760px)");
    const sync = () => setDefaultSize(mobile.matches ? 15 : 18);
    sync();
    mobile.addEventListener("change", sync);
    return () => mobile.removeEventListener("change", sync);
  }, []);
  const controls = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (override === null) return;
    const reader = controls.current?.closest<HTMLElement>(".full-document");
    reader?.style.setProperty("--reader-font-size", override + "px");
    return () => {
      reader?.style.removeProperty("--reader-font-size");
    };
  }, [override]);
  return (
    <div
      ref={controls}
      className="reading-control-group reader-settings"
      role="group"
      aria-label="Величина текста"
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Смањи текст"
        disabled={size <= minimum}
        onClick={() => setSize(Math.max(minimum, size - 2))}
      >
        <Minus />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label="Врати подразумевану величину текста"
        title="Врати подразумевану величину текста"
        onClick={() => setSize(null)}
      >
        <span aria-hidden="true">Аа</span>
        <span className="reader-font-size">{size}</span>
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Увећај текст"
        disabled={size >= 24}
        onClick={() => setSize(size === 15 ? 16 : size + 2)}
      >
        <Plus />
      </Button>
    </div>
  );
}
