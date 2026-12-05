import { useMemo } from "react";
import { windows } from "@/lib/live-voting";
import { rankSessionDeputies } from "./deputy-ranking";
import { useLocalWindowStandings } from "./local-standings";
import type { useAssemblySnapshot } from "./use-assembly-snapshot";
import { votingNow, type useVotingWindow } from "./use-voting-hours";

function resolveWindowRanking(
  { data, lastWindow }: ReturnType<typeof useAssemblySnapshot>,
  voting: ReturnType<typeof useVotingWindow>,
) {
  const windowSnapshot = data?.votingWindow ? data : lastWindow;
  const schedule = voting?.schedule;
  const now = votingNow();
  const latest = schedule?.on
    ? windows(schedule, schedule.on).findLast(({ start }) => start <= now)
    : undefined;
  const published = windowSnapshot?.votingWindow;
  const windowId = schedule?.windowId;
  const sameWindow =
    windowId === undefined ||
    published?.windowId === undefined ||
    windowId === published.windowId;
  const matchesWindow =
    published && (!latest || (sameWindow && published.endsAt > latest.start));
  const previousEnd =
    published && published.endsAt <= now ? published.endsAt : 0;
  const period = matchesWindow
    ? {
        ...published,
        endsAt: Math.max(published.endsAt, latest?.end ?? published.endsAt),
        asOf: windowSnapshot?.asOf ?? windowSnapshot?.updatedAt,
      }
    : latest && {
        startsAt: Math.max(latest.start, previousEnd),
        endsAt: latest.end,
        totals: [],
        windowId,
      };
  const final = Boolean(
    matchesWindow &&
    windowSnapshot &&
    period &&
    !voting?.open &&
    period.endsAt === published.endsAt &&
    published.endsAt <= now &&
    (windowSnapshot.asOf ?? windowSnapshot.updatedAt) >= published.endsAt,
  );
  return {
    period,
    updatedAt: matchesWindow ? windowSnapshot?.updatedAt : undefined,
    final,
  };
}

export function useWindowRanking(
  term: number,
  memberNames: ReadonlyMap<string, string>,
  current: ReturnType<typeof useAssemblySnapshot>,
  voting: ReturnType<typeof useVotingWindow>,
) {
  const { data, lastWindow } = current;
  const session = useMemo(
    () => resolveWindowRanking({ data, lastWindow }, voting),
    [data, lastWindow, voting],
  );
  const totals = useLocalWindowStandings(term, session.period);
  const ranked = useMemo(
    () =>
      totals?.length ? rankSessionDeputies(totals, memberNames) : undefined,
    [totals, memberNames],
  );
  const matchesWindow = session.updatedAt !== undefined;
  let message: string | undefined;
  if (session.period && !matchesWindow) {
    message = ranked
      ? "Приказани су ваши гласови и опомене до прве објаве резултата."
      : "Резултати овог термина још нису објављени.";
  } else if (!ranked) {
    message = matchesWindow
      ? "У овом термину нема гласова ни опомена."
      : current.failed
        ? "Резултати термина тренутно нису доступни."
        : data
          ? "Још нема објављених резултата по термину."
          : "Учитавање…";
  }
  return { ...session, ranked, message };
}
