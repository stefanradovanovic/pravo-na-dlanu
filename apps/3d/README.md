# Assembly 3D preview

Install the repository dependencies at the root with `npm ci`. In this directory, run `npm run dev -- --hostname 127.0.0.1 --port 3000` for development or `npm run build` to export `out/`. Run `npm run check:preview -- <base URL>` with a Playwright Chromium installation to check the three rooms and the vote links.

The tour uses the shared Assembly renderer. Central Hall and the Office show example results for fictional candidates. When a visitor chooses to vote, the room link opens `pravonadlanu.com` as a top-level page so the browser can use its existing voter session. The preview's Cloudflare headers restrict programmatic connections to its own origin. It has no voting bindings or secrets.

## Pages settings

Connect `pravo-na-dlanu-3d` to the same Git repository and set the following on the new project.

| Setting                | Value                                                                                                                                                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Root directory         | `apps/3d`                                                                                                                                                                                                                                                                      |
| Build command          | `npm --prefix ../.. ci && npm run build`                                                                                                                                                                                                                                       |
| Build output directory | `out`                                                                                                                                                                                                                                                                          |
| Build environment      | Node 24, build system v3, `SKIP_DEPENDENCY_INSTALL=true`                                                                                                                                                                                                                       |
| Production branch      | `master`, with automatic production builds disabled during preview                                                                                                                                                                                                             |
| Preview branches       | `codex/assembly-3d-preview` during the first PR                                                                                                                                                                                                                                |
| Watch paths            | `apps/3d/*`, `package.json`, `package-lock.json`, `tsconfig.json`, `src/app/institucije/skupstina/*`, `src/app/design-tokens.css`, `src/app/components.css`, `src/components/ui/*`, `src/lib/*`, `convex/hallPollContract.ts`, `convex/ratingContract.ts`, `public/assembly/*` |

Check the Pages preview before attaching the custom domain. Keep the Assembly directory, live voting URLs, Worker routes, and results bindings on the main project.
