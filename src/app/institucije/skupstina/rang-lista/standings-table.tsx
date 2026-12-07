"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import "./rating-ranking.css";

export function StandingsTable({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [overflow, setOverflow] = useState({
    horizontal: false,
    vertical: false,
  });

  useEffect(() => {
    const scroller = scrollRef.current;
    const table = tableRef.current;
    if (!scroller || !table) return;
    const observer = new ResizeObserver(() => {
      setOverflow({
        horizontal: scroller.scrollWidth > scroller.clientWidth,
        vertical: scroller.scrollHeight > scroller.clientHeight,
      });
    });
    observer.observe(scroller);
    observer.observe(table);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="assembly-ranking-wrap">
      <div
        aria-label="Табела резултата"
        className="assembly-ranking-scroll"
        ref={scrollRef}
        role="region"
        tabIndex={overflow.horizontal || overflow.vertical ? 0 : undefined}
      >
        <table aria-label={label} className="assembly-ranking" ref={tableRef}>
          {children}
        </table>
      </div>
    </div>
  );
}
