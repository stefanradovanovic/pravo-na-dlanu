import { belgradeTimeAsUtc, votingDay } from "./assembly-voting-week";

export const defaultSiteLimit = 3000;

export type SiteUsageSnapshot = {
  windowId: number;
  windowOn: number;
  revision: number;
  limit: number;
  vote: number;
  warning: number;
  confirmedAt: number;
};

export function validSiteLimit(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function configuredSiteLimit(
  now: number,
  configuredLimit: string | undefined,
  configuredOverride: string | undefined,
) {
  const regular = Number(configuredLimit ?? defaultSiteLimit);
  const match = configuredOverride?.match(/^(\d{4}-\d{2}-\d{2}):(\d+)$/);
  const limit =
    match &&
    regular > 0 &&
    match[1] === new Date(belgradeTimeAsUtc(now)).toISOString().slice(0, 10)
      ? Number(match[2])
      : regular;
  if (!validSiteLimit(limit)) throw Error("Invalid voting limit");
  return limit;
}

export function siteUsageAt(
  snapshot: SiteUsageSnapshot | undefined,
  now: number,
  windowId: number,
  windowOn: number | undefined,
) {
  if (
    !snapshot ||
    snapshot.windowId !== windowId ||
    snapshot.windowOn !== windowOn ||
    windowOn !== votingDay(now).startsAt
  )
    return null;
  const { vote, warning, limit, confirmedAt } = snapshot;
  const total = vote + warning;
  return {
    vote,
    warning,
    total,
    limit,
    remaining: Math.max(0, limit - total),
    confirmedAt,
  };
}

export function validSiteUsage(value: unknown): value is SiteUsageSnapshot {
  const s = value as SiteUsageSnapshot;
  return (
    !!s &&
    [
      s.windowId,
      s.windowOn,
      s.revision,
      s.limit,
      s.vote,
      s.warning,
      s.confirmedAt,
    ].every(validSiteLimit) &&
    s.confirmedAt > 0
  );
}

export function newerSiteUsage(
  incoming: SiteUsageSnapshot,
  cached: SiteUsageSnapshot | undefined,
) {
  if (!cached) return true;
  if (
    incoming.windowOn !== cached.windowOn &&
    incoming.windowId === cached.windowId
  )
    return incoming.confirmedAt > cached.confirmedAt;
  if (incoming.windowId !== cached.windowId)
    return incoming.windowId > cached.windowId;
  if (incoming.revision !== cached.revision)
    return incoming.revision > cached.revision;
  if (incoming.confirmedAt !== cached.confirmedAt)
    return incoming.confirmedAt > cached.confirmedAt;
  return incoming.vote + incoming.warning > cached.vote + cached.warning;
}
