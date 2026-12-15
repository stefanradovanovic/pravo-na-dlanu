import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "apps/3d/.next/**",
    ".wrangler/**",
    "apps/3d/.wrangler/**",
    "apps/3d/out/**",
    "build/**",
    "public/pagefind/**",
    "convex/_generated/**",
    "work/**",
    "analytics/.wrangler/**",
    "analytics/controls.generated.mjs",
    ".cache/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
