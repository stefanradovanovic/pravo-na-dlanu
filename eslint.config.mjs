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
    "build/**",
    "public/pagefind/**",
    "public/pdfjs/**",
    "convex/_generated/**",
    "work/**",
    "analytics/.wrangler/**",
    "analytics/controls.generated.mjs",
    ".cache/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
