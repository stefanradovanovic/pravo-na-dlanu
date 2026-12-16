import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

export function releaseDelay(value, now = Date.now()) {
  const target = Number(value);
  if (
    !Number.isSafeInteger(target) ||
    target <= 0 ||
    target % 1_800_000 !== 0 ||
    target - now > 300_000
  )
    throw Error("Invalid scheduled publication time");
  return Math.max(0, target - now);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let delay;
  while ((delay = releaseDelay(process.env.PUBLISH_AT)) > 0) await sleep(delay);
}
