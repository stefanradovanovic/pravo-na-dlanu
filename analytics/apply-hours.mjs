import { readFile, writeFile } from "node:fs/promises";
import { validHours } from "./hours.mjs";
const path = process.argv[2];
if (!path)
  throw Error("Supply the hours JSON downloaded from the private dashboard.");
const hours = JSON.parse(await readFile(path, "utf8"));
if (!validHours(hours)) throw Error("Invalid release hours");
await writeFile(
  new URL("../public/assembly-hours.json", import.meta.url),
  JSON.stringify({ open: hours.open, close: hours.close }) + "\n",
);
console.log(
  "Prepared the shared release schedule. Validate and publish both deployments together.",
);
