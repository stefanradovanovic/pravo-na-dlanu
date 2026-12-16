import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const timeline = "content/political-timeline.json";

export function pushEdition(cwd = process.cwd()) {
  function git(...args) {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  }

  const edition = git("rev-parse", "HEAD");
  const original = git("rev-parse", "HEAD^:" + timeline);
  if (git("diff", "--name-only", "HEAD^", "HEAD") !== timeline) {
    throw Error("Expected a timeline-only edition");
  }

  for (let attempt = 1; ; attempt++) {
    try {
      git("push", "origin", "HEAD:refs/heads/master");
      return;
    } catch (error) {
      if (attempt >= 3) throw error;
      git("fetch", "--no-tags", "origin", "refs/heads/master");
      const tip = git("rev-parse", "FETCH_HEAD");
      if (tip === git("rev-parse", "HEAD")) return;
      if (tip === git("rev-parse", "HEAD^")) throw error;
      if (git("rev-parse", tip + ":" + timeline) !== original) {
        throw Error(
          "The timeline changed on master. A fresh scan is required.",
        );
      }
      // Keep HEAD^ as the exact base used by news-patch.mjs for live readers.
      console.log("Reapplying the prepared edition on " + tip);
      git("switch", "--detach", tip);
      git("cherry-pick", edition);
    }
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  pushEdition();
}
