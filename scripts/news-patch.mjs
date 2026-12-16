import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function newsPatch(before, after) {
  const days = Object.fromEntries(
    Object.entries(after).filter(
      ([day, items]) => JSON.stringify(before[day]) !== JSON.stringify(items),
    ),
  );
  const removed = Object.keys(before).filter((day) => !(day in after));
  return { days, removed };
}

export function publicationPatch(before, after) {
  const patch = newsPatch(before, after);
  const additions = {};
  for (const [day, rows] of Object.entries(patch.days)) {
    const old = new Set(before[day]?.map((row) => row.headline));
    additions[day] = rows.flatMap((row, i) =>
      old.has(row.headline) ? [] : [i],
    );
  }
  return { ...patch, additions };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const file = "content/political-timeline.json";
  const before = JSON.parse(
    execFileSync("git", ["show", "HEAD^:" + file], {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    }),
  );
  const after = JSON.parse(readFileSync(file, "utf8"));
  console.log(JSON.stringify(publicationPatch(before, after)));
}
