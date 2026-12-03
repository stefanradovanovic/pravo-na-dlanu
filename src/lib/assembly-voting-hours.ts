import { belgradeTimeAsUtc, minuteMs } from "./assembly-voting-week";
import releaseHours from "../../public/assembly-hours.json";

// Whole hours on the Belgrade clock. Use 0 and 24 for all-day voting.
export const votingHours: { open: number; close: number } = releaseHours;
if (
  !Number.isInteger(votingHours.open) ||
  !Number.isInteger(votingHours.close) ||
  votingHours.open < 0 ||
  votingHours.close > 24 ||
  votingHours.open >= votingHours.close
)
  throw Error("Invalid Assembly voting hours");
const hourMs = 60 * minuteMs;
function localHour(time: number) {
  return new Date(belgradeTimeAsUtc(time)).getUTCHours();
}
export function votingOpen(time: number) {
  const hour = localHour(time);
  return hour >= votingHours.open && hour < votingHours.close;
}

// A publication covers the interval that just ended, including the closing one.
export function publicationDue(time: number, minutes: 10 | 30 | 60) {
  const slot = Math.floor(time / (10 * minuteMs)) * 10 * minuteMs;
  return slot % (minutes * minuteMs) === 0 && votingOpen(slot - 1);
}

export function nextPublication(time: number, minutes: 10 | 30 | 60) {
  const step = minutes * minuteMs;
  let next = Math.floor(time / step) * step + step;
  // Walk real instants so the spring and autumn clock changes are handled.
  while (!publicationDue(next, minutes)) next += step;
  return next;
}

export function nextVotingBoundary(time: number) {
  let next = Math.floor(time / hourMs) * hourMs + hourMs;
  const open = votingOpen(time);
  while (next < time + 26 * hourMs && votingOpen(next) === open) next += hourMs;
  return next;
}

// Convex cron uses UTC. Limit wake-ups to possible slots in CET and CEST.
// The action checks the actual offset and configured interval before any reads.
export function publicationCronHours() {
  const hours = new Set<number>();
  for (let hour = votingHours.open; hour <= votingHours.close; hour++) {
    for (const offset of [1, 2]) hours.add((hour - offset + 24) % 24);
  }
  return [...hours].sort((a, b) => a - b).join(",");
}
