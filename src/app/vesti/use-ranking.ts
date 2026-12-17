import { useEffect, useMemo, useState } from "react";
import type { Story } from "@/lib/news";
import type { Discussion } from "@/lib/news-threads";
import { fetchTotals } from "./news-discussion";

export function useRanking(rows: Story[], active: boolean) {
  const [snapshot, set] = useState<{
    rows: Story[];
    totals?: Record<string, Discussion>;
  }>();
  useEffect(() => {
    if (!active || !rows.length) return;
    const controller = new AbortController();
    const ids = [
      ...new Set(rows.flatMap((s) => [s.id, ...(s.mergedIds ?? [])])),
    ];
    async function refresh() {
      if (document.hidden) return;
      try {
        const totals = await fetchTotals(ids, controller.signal);
        if (!controller.signal.aborted) set({ rows, totals });
      } catch {
        if (!controller.signal.aborted) set({ rows });
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [active, rows]);
  return useMemo(() => {
    if (!active || !rows.length) return { reports: rows };
    if (snapshot?.rows !== rows)
      return { reports: rows, status: "Учитавање популарности…" };
    const totals = snapshot.totals;
    if (!totals)
      return {
        reports: rows,
        status:
          "Број коментара и реакција није доступан. Приказане су најновије вести.",
      };
    const scores = new Map(
      rows.map((s) => {
        let score = 0;
        for (const id of new Set([s.id, ...(s.mergedIds ?? [])])) {
          const thread = totals[id];
          score += thread.total;
          score += Object.values(thread.counts ?? {}).reduce(
            (a, b) => a + b,
            0,
          );
        }
        return [s, score];
      }),
    );
    return {
      reports: rows.toSorted((a, b) => scores.get(b)! - scores.get(a)!),
    };
  }, [rows, snapshot, active]);
}
