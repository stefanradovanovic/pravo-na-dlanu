# Assembly on the 3D site

Install dependencies from the repository root with `npm ci`. In this directory, run `npm run dev -- --hostname 127.0.0.1 --port 3001` for a local preview, or `npm run build` to export `out/`. Plain Next development omits the read-only Pages Functions. Run `npm run check:preview -- <Pages preview URL> [main-site preview URL]` with Playwright Chromium installed.

All voting belongs to `3d.pravonadlanu.com/skupstina`: deputy scores, warnings, Central Hall and President’s Office ballots, public standings and private grades. These use the existing model controls and dialogs. There are no standalone voting pages. The main site keeps the official deputy directory and forwards saved room and seat bookmarks to the model. Its former voting and rankings addresses redirect to 3D; `/skupstina?view=rankings` opens the existing table.

The room viewer and navigation live in `app/skupstina/`. Voting forms, credential storage, verification, room submissions and private grades live in `voting/`. Shared seating, card artwork, rendering and public result helpers remain in `src/`. The `assembly-build-boundaries` test ensures that the main site's entry points import neither the 3D viewer nor the voting engine.

Opening a deputy card starts the eligibility check. The ballot shows a known round limit immediately and waits for eligibility before displaying scores. Room ballots and private grades also render natively in the model. Configure `NEXT_PUBLIC_CONVEX_SITE_URL` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in the 3D project. The same Convex backend retains all votes, polls and limits; it enforces voter, network, score and shared quotas. Public room totals subscribe to Convex; rating publications and schedule updates arrive through the existing live stream, with read-only snapshot and clock feeds as recovery.

The uncached Worker document at `pravonadlanu.com/api/assembly-voter` restores an existing visitor's voter identity without loading the main application. `NEXT_PUBLIC_ASSEMBLY_VOTING_ORIGIN` names this identity source (production: `https://pravonadlanu.com`). This helper is not a voting page. It only accepts the trusted 3D parent and preserves the existing main-origin credential. New visitors receive the same credential on both origins. An identity or storage failure prevents submission instead of silently creating a different identity. Keep the helper during the migration so earlier votes, limits and personal grades remain associated with their owner.

## Local verification

Build the 3D project with `NEXT_PUBLIC_CONVEX_SITE_URL=https://votes-fixture.invalid`, the Turnstile test key and the production identity origin. Set a fixture `CF_PAGES_URL` to also exercise automatic mobile updates. Build the main project normally. Then run `node apps/3d/check-voting-panel.mjs` from the repository root. This browser check serves both exports under the production origins, mocks backend writes, and verifies native ballots, room cooldowns, private grades, identity migration, immediate feedback, failed-write rollback and blocked storage. It rejects requests for the removed main-site voting page. Fixture exports are for local testing only.

Run `node apps/3d/check-bookmarks.mjs` to verify directory and model navigation. Set `MAIN` and `MODEL` to the two preview origins. The model's `/modeli/skupstina` and room/seat redirects preserve saved bookmarks. The main catalog remains at `pravonadlanu.com/3d`.

## Pages settings and release order

- Project `pravo-na-dlanu-3d` uses root directory `apps/3d`, build command `npm --prefix ../.. ci && npm run build`, and output `out`.
- Set Node 24, build system v3 and `SKIP_DEPENDENCY_INSTALL=true`.
- Use `master` for production.
- The 3D project watches its app, shared Assembly/navigation/styles/utilities, Assembly content/assets and root dependency files. The main project excludes `apps/3d/*`, so voting-only changes do not rebuild the legal site.
- For the initial removal, deploy the fully native 3D build before the main build that removes the old pages. Future voting-only releases deploy just the 3D project. A rollback to the former iframe build must restore the matching main pages first. Leave Convex records, voter storage and the live Durable Object unchanged.
