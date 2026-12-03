# Private live dashboard

Cloudflare Access protects `pravonadlanu.com/admin/analitika` and its descendants.
The Worker also verifies the signed Access assertion, team, application audience,
expiry and exact owner email on every private request. Keep the Access allow
policy and the Worker OWNER_EMAIL variable in sync. There is no public dashboard
asset or Pages fallback. The separate public WebSocket sends only the published
balcony notice. Visitor reports are self-reported estimates and can include bots.

## Local checks

Install the root dependencies and run `npm ci` here. Run `npm test` and
`npm run dev -- --port 8788`. Open http://127.0.0.1:8788/admin/analitika.
The local entry bypasses Access on loopback only. Never deploy local.json.
Run `node browser-check.mjs` against a fresh local preview. It changes and
clears local settings. The Next development site on 127.0.0.1 connects to
that preview. Use another browser profile to simulate visitors because
opening the dashboard sets a one-year exclusion cookie on that browser.

## Release

Use `npm run deploy -- --var OWNER_EMAIL:ADDRESS` here for the production
Worker. The build bundles the repository's shadcn/UI SDK controls. Keep
workers.dev and preview URLs disabled. Check that signed-out dashboard,
data and settings requests redirect to Access. Verify signed-in access
using the owner account. The public site deploys separately from master.
Set NEXT_PUBLIC_LIVE_PRESENCE=0 and rebuild Pages to stop new connections
and live notices. Existing tabs need a reload.

The balcony message is public immediately. Clearing it restores the normal
closed-hours notice. The separate source pause still takes precedence.

Voting hours are staged privately. Download the saved schedule and run
`node analytics/apply-hours.mjs PATH_TO_DOWNLOAD` from the repository root.
Review the shared public/assembly-hours.json change. Run tests, typecheck,
build and hosting:check. Release Pages and the existing Convex voting backend
from that same revision outside both voting windows. Verify the schedule on
both sides. The dashboard reads the site's published file on load and cannot
verify the backend deployment. Roll back both together if needed.

The editor allows one or two whole hours per Belgrade day and excludes the
clock-change hour. This keeps the existing scheduled publication ceiling.
Actual vote traffic can change. No dashboard operation queries Convex.

## Data and limits

Visible tabs send a random browser identifier and pathname, excluding queries
and fragments, every 30 seconds and on supported navigation events. Local
storage reuses the identifier across tabs until 30 minutes of inactivity.
The previous value can remain on disk until the next visit. Blocked storage
can cause overcounting. The Worker does not store IP addresses or user agents.
Live socket attachments hold the current path. On disconnect SQLite keeps
only the identifier, last report time and minute buckets. Reports expire
after 30 minutes and cleanup normally runs within another five minutes.
Settings persist until changed. The owner exclusion affects future reports.

The visible dashboard polls one aggregate snapshot every 15 seconds. One
continuously visible dashboard uses up to 5,760 requests per day. At 5,000
visitors and four socket connections each, plan for about 25,760 Worker
requests plus existing Pages Functions and other account usage. Reconnects,
bots and multiple dashboards can raise this. Check Worker requests, Durable
Object requests, duration and SQLite reads/writes in Cloudflare. Stay on
Workers Free. Exhausting a shared quota can interrupt other functions too.

## Daily cutoff

A Cloudflare Cron Trigger checks account-wide Worker and Pages Function request
estimates every minute. At 70,000 it removes the script association from the
exact public presence route. New connections then fall through to static
Pages. Existing sockets, dashboard requests, Assembly APIs and other traffic
can still use resources. The count is sampled and delayed. The 30,000 buffer
is not a guaranteed reservation. Durable Object quotas are separate.

Set USAGE_GUARD_TOKEN as an encrypted Worker secret. Scope it to account
analytics read and Workers Routes edit on pravonadlanu.com. Never commit it.
The dashboard warns if checks fail or go stale. A failed check preserves the
last route state. On the first successful check after UTC midnight the guard
restores its paused route if the new day is below threshold. A Worker deploy
can reattach the route until the next check. If the guard is unavailable,
manually unbind only /live-presence and restore it after reset.
