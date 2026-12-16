import {
  belgradeTimeAsUtc,
  votingDay,
} from "../src/lib/assembly-voting-week.ts";
import { validSchedule, windows } from "../src/lib/live-voting.ts";

export function validWeekly(rule) {
  return (
    !!rule &&
    Array.isArray(rule.days) &&
    rule.days.length > 0 &&
    rule.days.length <= 7 &&
    new Set(rule.days).size === rule.days.length &&
    rule.days.every((d) => Number.isInteger(d) && d >= 0 && d < 7) &&
    validSchedule({ on: 0, start: rule.start, end: rule.end, paused: false })
  );
}

export function isWeekly(slot, rule) {
  return (
    !!rule &&
    slot.on === rule.on &&
    slot.start === rule.start &&
    slot.end === rule.end
  );
}

// Keep only the next occurrence in the dated calendar. One-off windows win ties.
export function weeklyCalendar(items, previous, now, replacement = undefined) {
  const existing = items.find((s) => isWeekly(s, previous));
  const calendar = items.filter((s) => s !== existing);
  const rule = replacement === undefined ? previous : replacement;
  if (!rule) return { calendar, weekly: null };
  const { days, start, end } = rule;
  let day = votingDay(now);
  const skipped = (previous?.skipped ?? []).filter((on) => on >= day.startsAt);
  if (replacement === undefined && !existing && previous.on >= day.startsAt)
    skipped.push(previous.on);
  // Allow for a clock change as well as all skipped and conflicting dates.
  for (
    let i = 0;
    i < 7 * (calendar.length + skipped.length + 2) + 1;
    i++, day = votingDay(day.endsAt)
  ) {
    const on = day.startsAt;
    const wall = belgradeTimeAsUtc(on);
    if (
      skipped.includes(on) ||
      !days.includes((new Date(wall).getUTCDay() + 6) % 7)
    )
      continue;
    const slot = { on, start, end, paused: false };
    const ranges = windows(slot, on);
    if (
      ranges.length !== 1 ||
      ranges[0].end <= now ||
      belgradeTimeAsUtc(ranges[0].start) !== wall + start * 60000 ||
      belgradeTimeAsUtc(ranges[0].end) !== wall + end * 60000 ||
      calendar.some((s) => s.on === on && s.start < end && start < s.end)
    )
      continue;
    if (existing && isWeekly(slot, previous)) slot.paused = existing.paused;
    calendar.push(slot);
    calendar.sort((a, b) => a.on - b.on || a.start - b.start);
    return {
      calendar,
      weekly: { days, start, end, on, skipped },
    };
  }
  throw Error("No upcoming weekly window");
}
