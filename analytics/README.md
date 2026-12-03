# Private live dashboard

Cloudflare Access protects `pravonadlanu.com/admin/analitika` and its descendants.
The Worker also verifies the signed Access assertion, team, application audience,
expiry and exact owner email on every private request. Keep the Access allow
policy and the Worker OWNER_EMAIL variable in sync. There is no public dashboard
asset or Pages fallback. The separate public WebSocket sends the public schedule, clock and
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

## Voting

The dashboard edits a one-time window for today in Belgrade with minute precision.
An end of 00:00 means the end of the same day. A pause can be resumed within that window. No window repeats.
The modal and balcony share one generated status and optional announcement.
Connected tabs receive changes immediately. Without the socket, the Assembly
clock endpoint supplies updates on refresh and periodic synchronization.

Configure the same independent ASSEMBLY_CONTROL_KEY secret in Convex and
the Worker. VOTING_ORIGIN must point at the production Convex HTTP service.
Deploy the Convex schema and functions, then the Worker and Pages. On its
first scheduled check the Worker retires undated schedules and leaves voting closed.
It persists pending edits, retries failed acknowledgements and broadcasts
only acknowledged changes. A dashboard edit uses one HTTP action and one
transaction. Analytics and notice-only edits make no Convex calls.

The vote mutation reads the persistent global allowance row, which also
holds the schedule. The first migration carries over existing daily totals.
The publication scheduler reserves at most 12 attempts per Belgrade day.
Pausing an open window can use a slot for closing results. Rescheduling
does not replenish the budget. After exhaustion results wait for the next
explicitly scheduled window on a later day. Failed attempts consume a slot. Keep the control row on rollback to
preserve quotas. The existing writes kill switch remains an emergency stop.

The dashboard shows the first refresh confirmed by the scheduler in Belgrade
time. Once due, it reads the existing public results snapshot for the next
slot. It ignores older schedule revisions and retries once a minute while
waiting for publication. This adds no Convex requests.

The owner can publish one extra current snapshot even after the automatic
budget is exhausted. This runs the signed publication once, leaves the next
job intact and broadcasts the publication time to connected pages. Failed
manual requests are never automatically retried. Check the ranking timestamp
before repeating a request whose outcome is unclear.

Daily vote and warning limits default to 10 and 5. The owner may set either
to zero. Changes persist across days and reuse the existing allowance row.
Browser and network counters, per-deputy cooldowns and the site-wide ceiling
still apply. Only the counters reset at Belgrade midnight.

The site-wide cap covers accepted ratings and warnings together in one window.
Pauses and edits to an active window keep both counters and the window's cap.
A new window starts with zero accepted actions and the configured default.
The dated Convex override supplies that default on its Belgrade date. A raised
cap can resume voting during the active, unpaused window.

The dashboard reads cached totals from the Worker and shows their confirmation
time. Schedule and limit acknowledgements carry the counts from the existing
control-row read. Each scheduled publication sends a small confirmation to the
Worker using the same row it already reads. The existing cap-exhaustion notice
also carries the final counts. Dashboard refreshes make no Convex requests.
If there is no confirmation yet, the dashboard waits for one of these events.

Cards and current rankings preview the visitor's own submissions. A rejected
request rolls back. The tab keeps accepted changes in session storage until
the published read time covers them or the voting week changes. This does
not change archived rankings, profile publication thresholds or the schedule.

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
