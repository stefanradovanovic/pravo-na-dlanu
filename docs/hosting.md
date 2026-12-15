# Cloudflare Pages

Build with Node 24, `npm ci`, `npm run build` and `npm run hosting:check`. Publish `out/`. The hosting check validates exported pages, redirects, metadata and the sitemap, and rejects local PDFs and PDF.js assets.

The main Pages project's build watch paths exclude `apps/3d/*` (including nested paths). GitHub's main-site validation also ignores pushes that only change `apps/3d/**`. The separate `pravo-na-dlanu-3d` project builds from `apps/3d`; changes to shared Assembly code or root dependencies still rebuild both sites.

On upgrade, the indexer moves the obsolete generated `public/pdfjs` directory into a unique backup under `.cache/`. The original Gazette remains linked from the transcribed law.

## Reusing build output

Enable [Pages build caching](https://developers.cloudflare.com/pages/configuration/build-caching/) in project settings. Pages can restore Next.js's `.next/cache` on later builds. The first build after a cache eviction does the full work. Check the logs for “Reused search index” and the number of reused law bodies. This saves build time, but each deployment still counts towards the build limit.

- Search fingerprints complete law titles, URLs, IDs and Markdown, the indexer's local imports, runtime and lockfile. A hit restores Pagefind and snippets into a clean public directory. The coverage date always comes from the current registry.
- Each law has a separate compressed HTML body entry. Its inputs include the document, rendering code, imported data and learning files. Add new dynamically read inputs to the key. Every build applies the current shell, navigation, metadata, scripts and redirects. The browser opens exported law pages through ordinary links.
- For a cold local run remove only the generated `.next/cache/pravo` directory before building. For a remote cold run clear the project's build cache. Neither cache is required for correctness.

## Assembly guest ratings

The Assembly page enables ratings when the following two public variables are present at build time. Use a separate Convex deployment and Turnstile widget for each environment.

| Location          | Variable                         | Value                                                          |
| ----------------- | -------------------------------- | -------------------------------------------------------------- |
| Next.js build     | `NEXT_PUBLIC_CONVEX_SITE_URL`    | Convex HTTP actions URL (`.convex.site` in production)         |
| Next.js build     | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Public Turnstile site key                                      |
| Convex deployment | `TURNSTILE_SECRET_KEY`           | Secret key for the matching Turnstile widget                   |
| Convex deployment | `RATINGS_ALLOWED_ORIGINS`        | Comma-separated browser origins, with scheme and optional port |

Add each browser hostname to the Turnstile widget. Private voting requests still go directly to the Convex HTTP action. Use separate bindings, origins and secrets for preview and production.

### Public Assembly snapshots

Article previews use `/podeli/{law}/{article}` and the corresponding `.png` URL. Each page contains Open Graph and Twitter metadata, an ordinary link to the article and a script that opens the reader at its anchor. Only published anchors from the exported `reader-assets/previews` index resolve. The function renders 1200 × 630 PNGs using resvg and local Literata subsets. User selections remain local. A static file server does not run the preview function.

Cloudflare Pages serves the exported site. The exported `_routes.json` sends `/podeli/*`, `/api/assembly-results` and `/api/assembly-time` to Pages Functions. The uncached time endpoint synchronizes voting controls and notices with the Serbian voting schedule. Static previews fall back to the device clock. Convex enforces the window independently. Current standings, chamber cards and published profile scores share a snapshot keyed by term and local voting week. Browsers never query Convex for these results. A missing snapshot returns 404 and the browser retries. Failed refreshes leave the previous successful snapshot available. Historical weeks use separate keys.

1. Bind a Cloudflare KV namespace as `ASSEMBLY_RESULTS` on Pages. Use a P-256 signing pair. Store only the base64 PKCS#8 private key in Convex as `ASSEMBLY_SIGNING_KEY` and the matching base64 SPKI public key on Pages as `ASSEMBLY_PUBLIC_KEY`. The publisher signs the exact JSON body. Pages checks the signature, timestamp and destination before accepting it. Set Convex `ASSEMBLY_PUBLISH_ORIGIN` to the canonical HTTPS origin without redirects, e.g. `https://pravonadlanu.com`.
2. Deploy Pages with its Functions directory and the static export, then deploy the matching Convex functions. Old live-query clients must reload. While voting is paused the site keeps its bundled archive and the scheduled publisher is disabled.
3. Seed or test publication with `npx convex run ratings:publishSnapshot '{"force":true}'` on the intended deployment (add `--prod` for production). Verify the JSON at `/api/assembly-results?term=15&week=<Monday epoch milliseconds>&period=current` after KV propagation. Only public aggregates belong there. Plain Next dev and static-only servers need a Pages proxy or a mocked endpoint for active voting tests.
4. Keep `ASSEMBLY_WRITES_ENABLED=false` in Convex until the public snapshot is verified. Set it to `true` to accept submissions during the window. Setting it back to `false` immediately stops new HTTP submissions without rebuilding. The separate source pause also disables scheduled publishing and shows the bundled archive. The [private dashboard](../analytics/README.md) sets a one-time window for today in Serbian time and pauses voting without a rebuild. The backend checks the current schedule inside each vote transaction. Ordinary publication is scheduled dynamically with at most 12 attempts per local day, shared across edits. An extended round publishes at 15-minute intervals through closing. Sunday closing totals also supply the archive and an empty Monday snapshot. Each run can backfill one missing earlier week. Profile scores still follow their separate publication delay, so late changes may appear in the next window.
5. Monitor the scheduled action, Cloudflare requests and KV usage, and team Database I/O in Convex. Estimate daily snapshot I/O by multiplying measured I/O per publication by the number of daily updates, then add other team usage. Compare that projection with remaining monthly I/O divided by remaining days, allowing for traffic spikes. Cache propagation can delay visibility briefly.

### Daily voting rules

Voting uses a random browser credential and a keyed hash of the network address supplied by Convex. Through December 6, 2026, the defaults are ten ratings from 0 to 10 and five warnings per window. Starting December 7 at 00:00 Serbian time, each browser can give the grades 1 through 12 once each per window, with five warnings by default. Each browser and shared IP can still give one grade and one warning per deputy in the same window. The lower remaining allowance applies. People on the same network share its quota. This does not identify individual people.

The save mutation checks and updates the browser, network and site-wide counters in the same transaction as the vote. The site-wide cap applies separately to each voting window. Set `ASSEMBLY_DAILY_LIMIT` in Convex to change the default cap of 3,000, or use the private dashboard to change the current window's cap while preserving its counts. Zero closes new submissions. Withdrawals do not restore slots. Personal quotas and deputy eligibility reset when voting reopens, including after a pause. Edits to a continuously open window preserve spent allowances. Weekly scores and events carry across windows. An in-progress window retains its existing records during migration.

Set `ASSEMBLY_DAILY_LIMIT_OVERRIDE` to `YYYY-MM-DD:limit` to change the default cap on a single calendar date in Serbian time. The regular cap applies on other dates. A configured regular cap of zero suppresses the dated default override.

Browser and network usage records expire at local midnight, including daylight saving transitions. A 00:10 UTC cleanup removes expired rows in batches of 256. Previously scheduled network cleanup jobs can finish. The dialog shows choices immediately and shares its pending eligibility read with a selection made before that read finishes. It reuses its last private read for up to a minute and invalidates it after submission. The server checks every write and returns the updated allowance.

After a scheduled snapshot is stored, Convex notifies the live Worker through the authenticated control endpoint. The Worker broadcasts the publication timestamp to open Assembly views on both origins. Views fetch the new public snapshot immediately and retry while KV propagation catches up. The scheduled refresh remains the fallback if a notification is missed; publication intervals are unchanged.

The weekly ranking resets Monday at midnight Serbian time. Profile totals retain the ten-rating threshold, three-changed-guest rule and delayed publication. Public results reflect the latest successful snapshot.

The period selector on the ranking page and in the 3D chamber shows public totals for finished voting weeks.

In the Convex dashboard’s Data tab, filter `deputyRatingTotals` by `term` and `weekStart` for archived weekly totals. The `weekStart` field is the Unix timestamp in milliseconds of Monday at 00:00 Serbian time. The private `deputyRatingEvents` table retains individual scores, warnings, and withdrawals accepted since weekly voting was enabled. A score of `null` records a withdrawal. Per-guest summaries and published profile results remain in `deputyRatings` and `deputyRatingResults`.

Rows created before weekly voting have an unset `weekStart` and keep their original cumulative values. These totals count toward the first weekly round, and any cooldown carried into that round expires at its original deadline or at the Monday reset, whichever comes first. Earlier score history is limited to the latest score and cumulative values the old system stored. When upgrading a deployment with older profile snapshots, run `npx convex run ratings:backfillPublishedSums '{"term":15}'` after updating its functions to fill in exact historical profile totals where they can be recovered.

For the voting dialog browser tests, run a local build with `NEXT_PUBLIC_CONVEX_SITE_URL=http://127.0.0.1:3211` and the public Turnstile test key. Set `PLAYWRIGHT_PORT` to its port and `ASSEMBLY_DIALOG_FIXTURE=1`, then run `npm run test:e2e -- tests/e2e/assembly-window.spec.ts`. Playwright supplies the clock and responses. The older optional `assembly-ratings.spec.ts` integration scenarios assume live subscriptions and rolling cooldowns and need migration before use with this schedule.

For a local Convex deployment use a separate signing pair and namespace, loopback origins and matching Turnstile test keys. Fixture network IDs are accepted only with the test secret on loopback. Hosted rating requests use Convex request metadata.

[Cloudflare Pages bindings](https://developers.cloudflare.com/pages/functions/bindings/) · [Turnstile test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)

## Independent news publishing

Production Pages binds `VESTI` to the dedicated `pravo-na-dlanu-vesti` KV namespace. Preview deployments without this binding serve the checked-in export. After deploying the functions, verify that the HTML for /vesti, a monthly archive and /vesti/stampa contains `data-live-index`. Add `content/political-timeline.json` to the main Pages project's excluded build watch paths, preserving the other exclusions. Remove this exclusion before rolling back to a static-only deployment.

For manual entries in `content/political-timeline.json`, use a content-only change, run `npx tsx --test tests/vesti.test.ts` and review the diff before merging into master. The Vesti workflow validates that file independently. The full CI workflow still runs for application changes. Corrections and removals follow the same process.

The **Hourly Vesti** workflow requests 16 hourly runs from 08:00 through 23:00 inclusive (српско време, Europe/Belgrade), including weekends. GitHub may delay runs. Scheduled jobs starting before 08:00 skip collection. Its source list in `scripts/news-sources.ts` is the editorial authorization for automatic publication. Each run reads public listings and feeds, filters Serbian public affairs, converts Latin headlines to Cyrillic, and skips previously used URLs and likely duplicates. RSS items and signed student statements normally require timestamps in the past six hours. From 08:00 until noon, recheck from 22:00 on the previous local calendar day, including the overlap before the final run. Dated official listings and BIRN can supply today's headlines without a time, plus yesterday's during catch-up. This only recovers items still present in source listings. Dates on automatic entries refer to publication in Europe/Belgrade. A student statement requires an explicit Студентска листа signature on the original post at studenti.org.rs. The workflow does not poll X or Instagram directly.

The master workflow sends at most one batch of new eligible headlines, optional RSS leads and related published headlines per run to the authenticated Worker in `scripts/news-worker.mjs`. Empty batches skip inference. The limit is 9,000 input bytes plus instructions and 512 output tokens. Logs include reported neurons. AI can filter unrelated items, order tied new items, group sources on one date and select a short attributed source sentence. It cannot write claims, URLs or timestamps. Signed student posts are protected from rejection and removal. Unreviewed items use the standard rules. Missing credentials, network errors and invalid responses leave the baseline intact. PR runs never receive the key.

Deploy Worker changes separately with `npx wrangler deploy --config scripts/wrangler.jsonc`. To rotate access, generate 32 random bytes encoded as lowercase hex, save that string as GitHub Actions secret `VESTI_EDITOR_KEY`, and set its SHA-256 digest (lowercase hex of the hash of the UTF-8 string without a newline) via `npx wrangler secret put KEY_HASH --config scripts/wrangler.jsonc`. Remove the GitHub secret to disable AI alone. Use manual dispatch without publishing to check the connection against new candidates.

**Retention and source updates**

The morning runs (08:00–11:59, српско време) retain today and the preceding 59 calendar dates for routine automatic reports. Later morning runs retry a missed cleanup without another scheduled job. Only entries with `automatic: true` can expire. Manual entries and entries marked `historical: true` stay permanently. The same AI batch identifies major milestones and local headline rules protect recognizable events during outages and in older editions. To protect a specific automatic entry manually, set `"historical": true` before expiry. Check the retention counts in the workflow log. To recover a removed item, copy just that entry from Git history and mark it historical before restoring it.

The publisher adds every matched article URL from the configured sources to the original story on that date. It can commit additional links without a new headline. Similarity checks guard against merging different procedural stages or conflicting numbers. Multiple links may reproduce the same dispatch and do not imply independent confirmation. Coverage depends on accessible listings and matching headlines.

Run `npx tsx scripts/publish-news.ts` for a read-only preview. The schedule and a manual dispatch with `publish` enabled commit only a validated, changed news file. An unavailable source is skipped. Total failure, more than 30 additions, failed tests or a competing push leave master unchanged. The workflow logs per-source counts. A count of zero may mean the feed is stale. Check the publisher periodically for changes in feed markup and for duplicates. To pause or roll back, disable **Hourly Vesti** in GitHub Actions before reverting the relevant content commit. Resume once the affected source or rule is corrected.

On the first news or sitemap request after five minutes, the Pages Function reads the public master file from GitHub and validates it before replacing the KV snapshot. A failed refresh keeps the last valid snapshot. Without any snapshot or reachable source it falls back to the exported site. KV propagation and upstream caching may add delay. Verify the affected date and sources on the public page after publishing. The print view, sitemap and `/vesti/feed.json` use the same data. Open news tabs check hourly while visible. Search and filters load the archive on demand. For local integration checks run `npx wrangler pages dev out --kv VESTI` after a build. Local KV is separate from production.
