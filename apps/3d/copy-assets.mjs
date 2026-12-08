import { copyFile, cp, mkdir } from "node:fs/promises";

const source = new URL("../../public/", import.meta.url);
const destination = new URL("./public/", import.meta.url);
await mkdir(destination, { recursive: true });
await Promise.all([
  cp(new URL("assembly/", source), new URL("assembly/", destination), {
    recursive: true,
  }),
  copyFile(
    new URL("project-support.png", source),
    new URL("project-support.png", destination),
  ),
]);
