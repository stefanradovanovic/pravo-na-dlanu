# Free Vercel hosting

The application exports static HTML, JavaScript, search files and document assets into `out/`. Reading, category navigation and search run without a server, database, CMS, AI API or paid storage service. Source refreshes run in GitHub Actions, outside Vercel requests.

## Standalone law pages

Each complete law remains a single Markdown source in `content/corpus/`. Production renders that source into ordinary HTML with the same Markdown renderer used in development. Legal text is present before JavaScript runs. Only the existing interactive controls (contents, article navigation, font size, examples, return link, copy and print) hydrate as isolated React roots. The PDF viewer loads separately for facsimiles. Search indexes and downloadable documents remain unchanged.

`npm run build` first exports the catalog and a law layout shell with Next.js, then `scripts/export-law-pages.tsx` renders every law and replaces legacy UUID and learning URLs with small redirects that preserve query parameters and article anchors. Links entering law pages must use ordinary anchors or browser navigation: Next.js client navigation expects RSC files that these documents deliberately do not generate. `next dev` continues to use the normal Next.js reader.

### Measured reduction (2026-11-06)

Local production exports of the same 846-document corpus, before and after this change; decimal MB, uncompressed files in `out/`:

| Output                            |    Before |     After |
| --------------------------------- | --------: | --------: |
| Entire deployable output          | 870.06 MB | 246.91 MB |
| HTML                              | 293.96 MB | 123.39 MB |
| Next navigation payloads (`.txt`) | 456.73 MB |   3.34 MB |
| Files                             |    10,753 |     3,971 |

The reduction is **623.15 MB (71.62%) per build**. This measures local deployment artifacts, not the Vercel team's current storage meter. Existing retained deployments still occupy their original space.

Before merging, this branch was synchronized with `c2ea5ab`, preserving the newer article subtitles, normalized document headings and 16px reader default. That combined build is **247,929,970 bytes (247.93 MB)** across 3,971 files; the comparison above records the isolated optimization before those presentation changes.

For example, the Labour Law HTML fell from 873,915 to 383,870 bytes (local gzip estimate: 140,183 to 63,435 bytes). The 2020 budget final-account law fell from 10,808,015 to 2,560,765 bytes. These are document HTML sizes, not total browser transfer including shared CSS/JavaScript.

`npm run build:measure -- before` and `npm run build:measure -- after` save reports under `.cache/`. Reports include hashes of every document's rendered legal text, article IDs, table/cell counts and source notices. All 846 before/after signatures matched exactly. Unit tests also validate source references; browser tests cover search, navigation, examples, printing, copying, redirects and PDF reading on desktop and mobile. `npm run hosting:check` rejects missing documents or regenerated law RSC payloads.

## Deploy later

1. In a personal Vercel Hobby account, import `stefanradovanovic/pravo-na-dlanu` through the GitHub integration. Use the repository root and Node.js 24.
2. Keep the checked-in `vercel.json` settings: framework **Other** (`null`), install `npm ci`, build `npm run build && npm run hosting:check`, output `out`. This publishes the Next.js static export directly and creates no runtime functions.
3. The static reader and directory deploy without environment variables. Guest ratings use the optional configuration below. The included `vercel.app` address avoids a domain registration cost.
4. After the initial deployment, check a direct `/propisi/{id}` URL, browser refresh, search, a scan document and the 404 page. Git pushes then rebuild the snapshot automatically.

**Use Git import** so source files are checked out directly during the build. Avoid the Hobby CLI's 100 MB source-upload limit as the corpus grows. Never exclude legal documents simply to fit an upload limit. Generated output and source uploads are different limits.

`npm run hosting:check` checks that every canonical law has a static HTML page and writes file counts, total bytes and the largest files to `.cache/hosting-report.json`. Run it after `npm run build`. This is a local readiness check; no Vercel deployment has been performed by this change.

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

Cloudflare Pages serves the exported site. The exported `_routes.json` sends `/api/assembly-results` and `/api/assembly-time` to Pages Functions. The uncached time endpoint synchronizes voting controls and notices with the Serbian voting schedule. Static previews fall back to the device clock. Convex enforces the window independently. Current standings, chamber cards and published profile scores share a snapshot keyed by term and local voting week. Browsers never query Convex for these results. A missing snapshot returns 404 and the browser retries. Failed refreshes leave the previous successful snapshot available. Historical weeks use separate keys.

1. Bind a Cloudflare KV namespace as `ASSEMBLY_RESULTS` on Pages. Use a P-256 signing pair. Store only the base64 PKCS#8 private key in Convex as `ASSEMBLY_SIGNING_KEY` and the matching base64 SPKI public key on Pages as `ASSEMBLY_PUBLIC_KEY`. The publisher signs the exact JSON body. Pages checks the signature, timestamp and destination before accepting it. Set Convex `ASSEMBLY_PUBLISH_ORIGIN` to the canonical HTTPS origin without redirects, e.g. `https://pravonadlanu.com`.
2. Deploy Pages with its Functions directory and the static export, then deploy the matching Convex functions. Old live-query clients must reload. While voting is paused the site keeps its bundled archive and the scheduled publisher is disabled.
3. Seed or test publication with `npx convex run ratings:publishSnapshot '{"force":true}'` on the intended deployment (add `--prod` for production). Verify the JSON at `/api/assembly-results?term=15&week=<Monday epoch milliseconds>&period=current` after KV propagation. Only public aggregates belong there. Plain Next dev and static-only servers need a Pages proxy or a mocked endpoint for active voting tests.
4. Keep `ASSEMBLY_WRITES_ENABLED=false` in Convex until the public snapshot is verified. Set it to `true` to accept submissions during the window. Setting it back to `false` immediately stops new HTTP submissions without rebuilding. The separate source pause also disables scheduled publishing and shows the bundled archive. The [private dashboard](../analytics/README.md) sets a one-time window for today in Serbian time and pauses voting without a rebuild. The backend checks the current schedule inside each vote transaction. Ordinary publication is scheduled dynamically with at most 12 attempts per local day, shared across edits. An extended round publishes at 15-minute intervals through closing. Sunday closing totals also supply the archive and an empty Monday snapshot. Each run can backfill one missing earlier week. Profile scores still follow their separate publication delay, so late changes may appear in the next window.
5. Monitor the scheduled action, Cloudflare requests and KV usage, and team Database I/O in Convex. Estimate daily snapshot I/O by multiplying measured I/O per publication by the number of daily updates, then add other team usage. Compare that projection with remaining monthly I/O divided by remaining days, allowing for traffic spikes. Cache propagation can delay visibility briefly.

### Daily voting rules

Voting uses a random browser credential and a keyed hash of the network address supplied by Convex. Through December 6, 2026, the defaults are ten ratings from 0 to 10 and five warnings per window. Starting December 7 at 00:00 Serbian time, each browser can give the grades 1 through 12 once each per window, with five warnings by default. Each browser and shared IP can still give one grade and one warning per deputy in the same window. The lower remaining allowance applies. People on the same network share its quota. This does not identify individual people.

The save mutation checks and updates the browser, network and site-wide counters in the same transaction as the vote. The site-wide cap applies separately to each voting window. Set `ASSEMBLY_DAILY_LIMIT` in Convex to change the default cap of 3,000, or use the private dashboard to change the current window's cap while preserving its counts. Zero closes new submissions. Withdrawals do not restore slots. Personal quotas and deputy eligibility reset when voting reopens, including after a pause. Edits to a continuously open window preserve spent allowances. Weekly scores and events carry across windows. An in-progress window retains its existing records during migration.

Set `ASSEMBLY_DAILY_LIMIT_OVERRIDE` to `YYYY-MM-DD:limit` to change the default cap on a single calendar date in Serbian time. The regular cap applies on other dates. A configured regular cap of zero suppresses the dated default override.

Browser and network usage records expire at local midnight, including daylight saving transitions. A 00:10 UTC cleanup removes expired rows in batches of 256. Previously scheduled network cleanup jobs can finish. The dialog reuses its last private read for up to a minute and invalidates it after submission. The server checks every write and returns the updated allowance.

The weekly ranking resets Monday at midnight Serbian time. Profile totals retain the ten-rating threshold, three-changed-guest rule and delayed publication. Public results reflect the latest successful snapshot.

The period selector on the ranking page and in the 3D chamber shows public totals for finished voting weeks.

In the Convex dashboard’s Data tab, filter `deputyRatingTotals` by `term` and `weekStart` for archived weekly totals. The `weekStart` field is the Unix timestamp in milliseconds of Monday at 00:00 Serbian time. The private `deputyRatingEvents` table retains individual scores, warnings, and withdrawals accepted since weekly voting was enabled. A score of `null` records a withdrawal. Per-guest summaries and published profile results remain in `deputyRatings` and `deputyRatingResults`.

Rows created before weekly voting have an unset `weekStart` and keep their original cumulative values. These totals count toward the first weekly round, and any cooldown carried into that round expires at its original deadline or at the Monday reset, whichever comes first. Earlier score history is limited to the latest score and cumulative values the old system stored. When upgrading a deployment with older profile snapshots, run `npx convex run ratings:backfillPublishedSums '{"term":15}'` after updating its functions to fill in exact historical profile totals where they can be recovered.

For the voting dialog browser tests, run a local build with `NEXT_PUBLIC_CONVEX_SITE_URL=http://127.0.0.1:3211` and the public Turnstile test key. Set `PLAYWRIGHT_PORT` to its port and `ASSEMBLY_DIALOG_FIXTURE=1`, then run `npm run test:e2e -- tests/e2e/assembly-window.spec.ts`. Playwright supplies the clock and responses. The older optional `assembly-ratings.spec.ts` integration scenarios assume live subscriptions and rolling cooldowns and need migration before use with this schedule.

For a local Convex deployment use a separate signing pair and namespace, loopback origins and matching Turnstile test keys. Fixture network IDs are accepted only with the test secret on loopback. Hosted rating requests use Convex request metadata.

[Cloudflare Pages bindings](https://developers.cloudflare.com/pages/functions/bindings/) · [Turnstile test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)

## Free-tier conditions

Checked against Vercel documentation on 2026-11-05. Hobby is for **personal, non-commercial** use. It currently includes 100 GB Fast Data Transfer and 1,000,000 CDN requests. Large scans consume more transfer than text pages. Vercel may pause service after a limit is exceeded; free hosting is not unlimited or guaranteed at every traffic level. A commercial project needs an appropriate plan.

Vercel currently allows 45 minutes per build and 23 GB build disk. It does not apply its CLI's 15,000 source-file upload limit to files generated during a Git build. Keep the constrained static-generation settings in `next.config.ts`; check build duration and usage after deployment.

Sources: [Hobby plan](https://vercel.com/docs/plans/hobby), [platform limits](https://vercel.com/docs/limits), [static configuration](https://vercel.com/docs/project-configuration/vercel-json).
