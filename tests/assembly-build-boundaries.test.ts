import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

test("main-site entry points do not bundle the 3D viewer or voting engine", async () => {
  const result = await build({
    entryPoints: [
      "src/app/home-explorer.tsx",
      "src/app/institucije/skupstina/member-directory.tsx",
      "src/app/institucije/skupstina/assembly-shell.tsx",
    ],
    outdir: "unused",
    bundle: true,
    write: false,
    metafile: true,
    packages: "external",
    platform: "browser",
    loader: { ".css": "empty" },
  });
  const viewerModules = Object.keys(result.metafile.inputs).filter(
    (path) =>
      path.startsWith("apps/3d/") ||
      /\/(guest-credential|rating-client|personal-rating-board|member-rating|turnstile|use-hall-voting)\.[tj]sx?$/.test(
        path,
      ) ||
      /\/(seat-view|assembly-room-view|use-chamber-view|chamber-scene)\.[tj]sx?$/.test(
        path,
      ),
  );
  assert.deepEqual(viewerModules, []);
});
