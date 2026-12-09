# Assembly on the 3D site

Install dependencies from the repository root with `npm ci`. In this directory, use `npm run dev -- --hostname 127.0.0.1 --port 3001` for UI development, or `npm run build` to export `out/`. Set `NEXT_PUBLIC_ASSEMBLY_MODEL_URL=http://127.0.0.1:3001/skupstina` when starting the main site's local dev server to try the directory link. The deployed Pages preview includes the public feeds. Plain Next development serves the interface and omits the Pages Functions. Run `npm run check:preview -- <Pages preview URL> [main-site preview URL]` with Playwright Chromium installed.

The catalog lives at `https://pravonadlanu.com/3d`. The old 3D home page redirects there after the main catalog is deployed. The Assembly model at `/skupstina` opens the existing Great Hall viewer with the shared deputy cards and room controls. Cloudflare redirects the previous `/modeli/skupstina` address to this route. Keep the redirect for saved room and seat bookmarks. The Great Hall receives the public rating clock and snapshots through same-origin read-only Pages Functions. The Central Hall and President’s Office subscribe to the existing public Convex results.

The directory and rankings live on `pravonadlanu.com`. The old 3D directory URL preserves room and deputy bookmarks and sends directory visits to the main site. The old 3D rankings URL forwards to the main-site rankings.

The room viewer, its wrapper and navigation hook live only in `app/skupstina/`. The main site imports the shared bookmark helpers from `src/lib/assembly-navigation.ts` and forwards old viewer bookmarks to this subdomain. It does not import or mount a second room viewer. Card artwork, seating data, public snapshots and the rendering engine remain shared. The `assembly-build-boundaries` test checks the main-site dependency graph.

Deputy scoring and warnings render directly in the 3D app. Their controls and instructions appear immediately, while eligibility is checked in the background. The app calls the existing Convex HTTP action and renders Turnstile locally when verification is required. Configure `NEXT_PUBLIC_CONVEX_SITE_URL` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` for the 3D build, and allow its origin in Convex and the Turnstile widget. The backend continues to enforce voter, network, score and shared limits.

A small, uncached document at `pravonadlanu.com/api/assembly-voter` preserves the existing voter identity. The live Worker serves it without loading the main site's application. It accepts messages only from the 3D parent and preserves an existing main-site credential. New visitors receive the same credential on both origins. Failure to restore it prevents a submission instead of silently creating a different identity. The forms render while this handoff runs. Room voting and the private grades view retain their existing main-origin panels.

## Previewing voting inside the model

Set `NEXT_PUBLIC_ASSEMBLY_VOTING_ORIGIN` to the origin serving the voting panel. For the public release, use `https://pravonadlanu.com` after `/institucije/skupstina/glasanje` is live. The 3D viewer opens this panel in a dialog and shows a standalone recovery link only if the frame does not respond or storage is blocked. The panel uses the existing main-origin voter credential and services. Keep this setting enabled while the directory forwards room and seat bookmarks. For a rollback across the path change, restore the previous main deployment first so its links still use the older path, then restore the previous panel-enabled 3D deployment. To restore legacy voting, first restore the main Pages deployment with both the old viewer and the panel, verify a deputy bookmark there, then restore the flag-off 3D deployment. Leave Convex and voter storage unchanged.

The browser check in `check-voting-panel.mjs` serves the static builds locally under the two production origins and intercepts the voting service. Build the main project with `NEXT_PUBLIC_CONVEX_SITE_URL=https://votes-fixture.invalid`, `NEXT_PUBLIC_CONVEX_URL=https://polls-fixture.invalid`, and the Turnstile test site key. Build the 3D project with `NEXT_PUBLIC_ASSEMBLY_VOTING_ORIGIN`=`https://pravonadlanu.com`, then run `node apps/3d/check-voting-panel.mjs` from the repository root. These fixture builds are for local testing.

## Pages settings

- Project `pravo-na-dlanu-3d` uses root directory `apps/3d`, build command `npm --prefix ../.. ci && npm run build`, and output `out`.
- Set Node 24, build system v3 and `SKIP_DEPENDENCY_INSTALL=true`.
- Use `master` for production and enable only the designated review branch for this preview.
- Watch `apps/3d/*`, the shared Assembly and navigation components, shared styles and utilities, the Assembly content and assets, and the root dependency files. The main build owns the legal corpus and law index.

Run `node apps/3d/check-bookmarks.mjs` from the repository root to verify directory and model navigation without voting. Set `MAIN` and `MODEL` to the two preview origins to check a preview.
