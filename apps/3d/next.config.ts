import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  env: {
    NEXT_PUBLIC_ASSEMBLY_VIEW_ONLY: "1",
    NEXT_PUBLIC_CONVEX_URL: "https://valuable-warbler-786.convex.cloud",
    NEXT_PUBLIC_CONVEX_SITE_URL: "",
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
  },
  turbopack: {
    root: path.resolve(import.meta.dirname, "../.."),
    rules: {
      "globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default config;
