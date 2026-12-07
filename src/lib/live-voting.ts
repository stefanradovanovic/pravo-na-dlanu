import initial from "./initial-assembly-hours.json";
import { belgradeTimeAsUtc, minuteMs, votingDay } from "./assembly-voting-week";

export const extendedRefreshMinutes = 15;
export const minRefreshMinutes = 10;
export const maxRefreshMinutes = 180;

export function validRefreshMinutes(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= minRefreshMinutes &&
    value <= maxRefreshMinutes
  );
}

export type Schedule = {
  extended?: boolean;
  publicationInterval?: typeof extendedRefreshMinutes;
  refreshMinutes?: number;
  fullUntil?: number;
  on?: number;
  start: number;
  end: number;
  paused: boolean;
};
export function extendsVotingSchedule(previous: Schedule, next: Schedule) {
  return (
    !!next.on &&
    next.on === previous.on &&
    next.start === previous.start &&
    next.end > previous.end &&
    next.paused === previous.paused
  );
}
export function votingWindowId(
  previous: Schedule & { windowId?: number },
  next: Schedule,
  now: number,
  revision: number,
) {
  if (next.on !== previous.on) return revision;
  if (
    next.on &&
    (next.start !== previous.start || next.end !== previous.end) &&
    !extendsVotingSchedule(previous, next) &&
    !windows(previous, now).some((window) => window.end > now)
  )
    return revision;
  return previous.windowId ?? 0;
}
export const defaultSchedule: Schedule = {
  on: 0,
  start: initial.open * 60,
  end: initial.close * 60,
  paused: false,
};
export const publicationLimit = 12;
export function fixedRefreshMinutes(s: Schedule) {
  return s.refreshMinutes ?? s.publicationInterval;
}

export function validSchedule(s: unknown): s is Schedule {
  const v = s as Schedule;
  return (
    !!v &&
    Number.isSafeInteger(v.on) &&
    Number.isInteger(v.start) &&
    Number.isInteger(v.end) &&
    v.start >= 0 &&
    v.end <= 1440 &&
    v.start < v.end &&
    typeof v.paused === "boolean" &&
    (v.refreshMinutes === undefined || validRefreshMinutes(v.refreshMinutes))
  );
}
export function clock(m: number) {
  return (
    String(Math.floor(m / 60) % 24).padStart(2, "0") +
    ":" +
    String(m % 60).padStart(2, "0")
  );
}
export function period(s: Schedule) {
  return clock(s.start) + "–" + clock(s.end);
}
// Split the clock-change day at the European transition (01:00 UTC).
// Intersect each constant-offset segment with the requested local minutes.
export function windows(s: Schedule, time: number) {
  const { startsAt: a, endsAt: b } = votingDay(time);
  const transition = Math.ceil(a / 86400000) * 86400000 + 3600000;
  const cuts = b - a === 86400000 ? [a, b] : [a, transition, b];
  const result: { start: number; end: number }[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const from = cuts[i - 1],
      midnight = from - (belgradeTimeAsUtc(from) % 86400000);
    const start = Math.max(from, midnight + s.start * minuteMs),
      end = Math.min(cuts[i], midnight + s.end * minuteMs);
    if (end <= start) continue;
    const last = result.at(-1);
    if (last?.end === start) last.end = end;
    else result.push({ start, end });
  }
  return result;
}
export function statusAt(s: Schedule, now: number) {
  if (s.on && s.on > now) {
    const date = new Intl.DateTimeFormat("sr-Cyrl-RS", {
      timeZone: "Europe/Belgrade",
      dateStyle: "medium",
    }).format(s.on);
    return {
      open: false,
      paused: s.paused,
      scheduled: !s.paused,
      finished: false,
      until: s.on,
      message:
        (s.paused ? "Паузирано" : "Заказано") +
        " · " +
        date +
        " · " +
        period(s) +
        " · српско време",
    };
  }
  const day = votingDay(now),
    next =
      s.on === day.startsAt
        ? windows(s, now).find((w) => w.end > now)
        : undefined;
  if (!next)
    return {
      open: false,
      paused: false,
      scheduled: false,
      finished: s.on === day.startsAt,
      until: day.endsAt,
      message:
        s.on === day.startsAt
          ? "Данашње гласање је завршено."
          : "Тренутно нема заказаног гласања.",
    };
  const open = !s.paused && !!next && next.start <= now;
  if (open && s.fullUntil && now < s.fullUntil)
    return {
      open: false,
      paused: false,
      scheduled: false,
      finished: false,
      until: Math.min(next.end, s.fullUntil),
      message:
        "Гласање је затворено. Достигнут је лимит оцена и опомена за овај термин.",
    };
  const until = s.paused ? next.end : open ? next.end : next.start;
  const local = (at: number) =>
    clock(Math.floor((belgradeTimeAsUtc(at) % 86400000) / minuteMs));
  const message = s.paused
    ? "Гласање је привремено паузирано."
    : open
      ? `${s.extended ? "Гласање је продужено до" : "Гласање је отворено до"} ${local(next.end)}.`
      : "Гласање је заказано за данас од " +
        local(next.start) +
        " до " +
        local(next.end) +
        " по српском времену.";
  return {
    open,
    until,
    message,
    paused: s.paused,
    scheduled: !s.paused && !open,
    finished: false,
  };
}
// Space the remaining slots across the remaining open minutes, including close.
// Recompute after each change without replenishing the day's budget.
export function nextSlot(
  s: Schedule,
  after: number,
  used: number,
): number | null {
  if (s.on && s.on > after) {
    after = s.on;
    used = 0;
  }
  const fixedMinutes = fixedRefreshMinutes(s);
  if (
    s.paused ||
    s.on !== votingDay(after).startsAt ||
    (!fixedMinutes && used >= publicationLimit)
  )
    return null;
  const remaining = publicationLimit - used,
    cursor = after;
  const remainingWindows = windows(s, cursor).filter((w) => w.end > cursor);
  if (fixedMinutes) {
    const window = remainingWindows[0];
    if (!window) return null;
    const interval = fixedMinutes * minuteMs;
    const elapsed = Math.max(0, cursor - window.start);
    return Math.min(
      window.end,
      window.start + (Math.floor(elapsed / interval) + 1) * interval,
    );
  }
  const close = remainingWindows.at(-1)?.end;
  // Always keep the closing publication, even if a session is opened or
  // resumed with less than one full minute left.
  if (close !== undefined && close - cursor <= 10 * minuteMs) return close;
  const spans = remainingWindows
    .map((w) => ({
      ...w,
      start: Math.max(w.start, Math.ceil(cursor / minuteMs) * minuteMs),
    }))
    .filter((w) => w.end > w.start);
  const duration = spans.reduce((n, w) => n + w.end - w.start, 0);
  if (remaining > 0 && duration) {
    let delay = Math.min(
      duration,
      Math.max(10, Math.ceil(duration / minuteMs / remaining)) * minuteMs,
    );
    for (const w of spans) {
      if (delay <= w.end - w.start) return w.start + delay;
      delay -= w.end - w.start;
    }
  }
  return null;
}
