# Assembly on the 3D site

Install dependencies from the repository root with `npm ci`. In this directory, use `npm run dev -- --hostname 127.0.0.1 --port 3001` for UI development, or `npm run build` to export `out/`. Set `NEXT_PUBLIC_ASSEMBLY_MODEL_URL=http://127.0.0.1:3001/modeli/skupstina` when starting the main site's local dev server to try the directory link. The deployed Pages preview includes the public feeds. Plain Next development serves the interface and omits the Pages Functions. Run `npm run check:preview -- <Pages preview URL> [main-site preview URL]` with Playwright Chromium installed.

The catalog lives at `https://pravonadlanu.com/3d`. The old 3D home page redirects there after the main catalog is deployed. The Assembly model at `/modeli/skupstina` opens the existing Great Hall viewer with the shared deputy cards and room controls. The Great Hall receives the public rating clock and snapshots through same-origin read-only Pages Functions. The Central Hall and President’s Office subscribe to the existing public Convex results.

The directory and rankings live on `pravonadlanu.com`. The old 3D directory URL preserves room and deputy bookmarks and sends directory visits to the main site. The old 3D rankings URL forwards to the main-site rankings.

Voting and private ratings open on `pravonadlanu.com` using the corresponding room or deputy link. Vote credentials, Turnstile and voting administration stay on the main origin. The 3D build omits the write endpoint and site key. Its response headers permit only same-origin connections and the public Convex results subscription.

## Pages settings

- Project `pravo-na-dlanu-3d` uses root directory `apps/3d`, build command `npm --prefix ../.. ci && npm run build`, and output `out`.
- Set Node 24, build system v3 and `SKIP_DEPENDENCY_INSTALL=true`.
- Use `master` for production and enable only the designated review branch for this preview.
- Watch `apps/3d/*`, the shared Assembly and navigation components, shared styles and utilities, the Assembly content and assets, and the root dependency files. The main build owns the legal corpus and law index.
