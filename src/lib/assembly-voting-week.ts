const dayMs = 86_400_000;
export const minuteMs = 60_000;
const belgradeTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Belgrade",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

export function belgradeTimeAsUtc(timestamp: number) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    belgradeTime
      .formatToParts(timestamp)
      .map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(year, month - 1, day, hour, minute);
}

function belgradeMidnight(utcMidnight: number) {
  // Belgrade changes its clocks after midnight, so UTC midnight still has the right offset.
  return utcMidnight - (belgradeTimeAsUtc(utcMidnight) - utcMidnight);
}

export function votingDay(timestamp: number) {
  const local = Math.floor(belgradeTimeAsUtc(timestamp) / dayMs) * dayMs;
  return {
    startsAt: belgradeMidnight(local),
    endsAt: belgradeMidnight(local + dayMs),
  };
}

export function votingDate(timestamp: number) {
  return new Date(belgradeTimeAsUtc(timestamp)).toISOString().slice(0, 10);
}

export function votingMidnight(date: string) {
  const noon = Date.parse(date + "T12:00Z");
  return Number.isFinite(noon) && votingDate(noon) === date
    ? votingDay(noon).startsAt
    : NaN;
}

// Choose the first occurrence during the autumn clock change. Reject skipped minutes.
export function votingInstant(value: string) {
  const wall = Date.parse(value + ":00Z");
  return [wall - 7200000, wall - 3600000].find(
    (t) => Number.isFinite(t) && belgradeTimeAsUtc(t) === wall,
  );
}

export function assemblyVotingWeek(timestamp: number) {
  const localDate = Math.floor(belgradeTimeAsUtc(timestamp) / dayMs) * dayMs;
  const daysSinceMonday = (new Date(localDate).getUTCDay() + 6) % 7;
  const monday = localDate - daysSinceMonday * dayMs;
  return {
    startsAt: belgradeMidnight(monday),
    endsAt: belgradeMidnight(monday + 7 * dayMs),
  };
}

export function formatVotingCountdown(endsAt: number, now: number) {
  const remaining = Math.max(0, Math.ceil((endsAt - now) / minuteMs));
  return [
    { label: "дана", value: String(Math.floor(remaining / 1_440)) },
    {
      label: "сати",
      value: String(Math.floor(remaining / 60) % 24).padStart(2, "0"),
    },
    { label: "минута", value: String(remaining % 60).padStart(2, "0") },
  ];
}
