import { copyFile, mkdir } from "node:fs/promises";

const source = new URL("../../public/assembly/", import.meta.url);
const destination = new URL("./public/assembly/", import.meta.url);
const files = [
  "assembly-emblem.webp",
  "great-arms.webp",
  "lesser-arms.webp",
  "state-flag.webp",
];

await mkdir(destination, { recursive: true });
await Promise.all(
  files.map((name) =>
    copyFile(new URL(name, source), new URL(name, destination)),
  ),
);
