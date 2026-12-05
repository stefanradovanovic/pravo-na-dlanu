import { build } from "esbuild";
import { writeFile } from "node:fs/promises";
const bundle = await build({
  entryPoints: ["dashboard.jsx"],
  bundle: true,
  write: false,
  minify: true,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
await writeFile(
  "controls.generated.mjs",
  "export default " + JSON.stringify(bundle.outputFiles[0].text) + ";",
);
