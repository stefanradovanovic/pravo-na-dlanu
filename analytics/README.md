# Private Assembly voting dashboard

Open the dashboard at `pravonadlanu.com/admin`. Before deploying the new routes,
set the existing production Cloudflare Access application's path to `/admin`
so its owner policy covers both URLs and all descendants. Retain the existing
application audience. Verify signed-out and owner access. The previous dashboard URL is retired.
The Worker also verifies the signed Access assertion, team, application audience,
expiry and exact owner email on every private request. Keep the Access allow
policy and the Worker OWNER_EMAIL variable in sync. There is no public dashboard
asset or Pages fallback. Visible public tabs, including standalone law readers,
use one connection at `/api/assembly-live`. Assembly pages also use that
connection for voting updates. The authenticated dashboard
receives the site total at `/admin/live`. The total represents active
public tabs. Opening the dashboard sets a browser-level exclusion for the
remainder of the Access session. The cookie is scoped to `/api/assembly-live`.
Public tabs in that browser keep receiving voting updates.

## Local checks

Install the root dependencies and run `npm ci` here. Run
`npm run dev -- --port 8788`. Open http://127.0.0.1:8788/admin.
The local entry bypasses Access on loopback only. Never deploy local.json.
Run `node browser-check.mjs` against a fresh local preview. It changes and
clears local settings. The Next development site on 127.0.0.1 connects to
that preview. If 8788 is in use, set `NEXT_PUBLIC_ASSEMBLY_PREVIEW_PORT` for
the Next preview and `ASSEMBLY_DASHBOARD_PORT` for the browser check to the
Worker's local port.

## Release

Use `npm run deploy -- --var OWNER_EMAIL:ADDRESS` here for the production
Worker. The build bundles the repository's shadcn/UI SDK controls. Keep
workers.dev and preview URLs disabled. Check that signed-out dashboard,
data and settings requests redirect to Access. Verify signed-in access
using the owner account. The public site deploys separately from master.
Deploy the Worker before the Pages build so the new Assembly socket route
is ready when visitors open the updated site.

## Voting

Choose a room from the dashboard dropdown. Each room lists its votes in chronological order. Dates and times use Serbian time. Windows in one room may touch but cannot overlap. Different rooms can vote simultaneously.

The Great Hall keeps the earliest window in the live control and stores subsequent windows in the Cloudflare Durable Object. An alarm promotes the next window when the current one ends, even if the dashboard is closed. The scheduled Worker also checks for overdue changes. Use **Нови термин** to add another window.

In Central Hall and the Office, enter the question, options, date, start and end in one form. Scheduling saves the poll and both jobs together. Saving a draft remains optional. Convex opens the draft and publishes final results at closing, including when paused. An unfinished manual vote blocks a scheduled opening in that room. Finish it and reschedule the missed draft. Removing a time keeps the draft.

Run `node calendar-browser-check.mjs` against an empty local Great Hall calendar and `node scheduling-browser-check.mjs` against isolated local Convex rooms. These checks change local data and wait for real scheduled jobs.

For recurring Great Hall windows, select **Недељни распоред**, choose weekdays and hours, then **Сачувај недељни распоред**. The Worker stores one weekly pattern and schedules its next occurrence in Serbian time, starting today if the window has not ended. It repeats until disabled. An overlapping one-time window takes precedence. Invalid or split windows on clock-change days are skipped. Pause, edit or skip an individual occurrence from the calendar. **Измени недељни распоред** changes the pattern. **Искључи понављање** removes the generated window immediately, including an active one, and preserves one-time windows. Central Hall and Office polls remain one-time events.

An end of 00:00 means the end of the same day. A pause can be resumed within that window.
The modal and balcony share one generated status and optional announcement.
Connected tabs receive changes immediately. Without the socket, the Assembly
clock endpoint supplies updates on refresh and periodic synchronization.

Configure the same independent ASSEMBLY_CONTROL_KEY secret in Convex and
the Worker. VOTING_ORIGIN must point at the production Convex HTTP service.
Deploy the Convex schema and functions, then the Worker and Pages. On its
first scheduled check the Worker retires undated schedules and leaves voting closed.
It persists pending edits, retries failed acknowledgements and broadcasts
only acknowledged changes. A dashboard edit uses one HTTP action and one
transaction. Notice-only edits make no Convex calls.

The vote mutation reads the persistent global allowance row, which also
holds the schedule. The first migration carries over existing daily totals.
The default schedule reserves at most 12 attempts per local day for ordinary
windows. Extended windows default to 15-minute intervals from the scheduled start
and at closing, even after those 12 attempts. In **Резултати Велике сале**, save an
interval of 10–180 minutes to use a fixed schedule through closing. The setting
persists across windows and takes precedence over both defaults. Clear the field
and save to restore the default schedule. The refresh interval keeps the current
window, results and spent allowances. Pausing can use a remaining ordinary
publication for closing results. Failed attempts consume a slot. Keep the control row on rollback to
preserve quotas. The existing writes kill switch remains an emergency stop.

The dashboard shows the first refresh confirmed by the scheduler in Serbian
time. Once due, it reads the existing public results snapshot for the next
slot. It ignores older schedule revisions and retries once a minute while
waiting for publication. This adds no Convex requests.

The owner can select **Објави пресек сада** in **Резултати Велике сале** to
publish a current snapshot at any time. This runs the signed publication once, leaves the next
job intact and broadcasts the publication time to connected pages. Failed
manual requests are never automatically retried. Check the ranking timestamp
before repeating a request whose outcome is unclear.

Per-window grade and warning limits default to 12 and 5 from December 7, 2026
in Serbian time. Each grade from 1 to 12 can be given once per browser and once
per network in a window. The private board shows the grades given by that browser.
The owner may set either limit to zero. Changes persist across days and reuse
the existing allowance row.
Changing either limit during voting applies it to the counts already spent.
To extend the same round, leave its start time and set a later end time in
**Време гласања**, then select **Продужи гласање**. The extension keeps the
results, spent allowances and per-deputy checks for each browser and network.
Those checks and allowances start fresh when a new round opens.

The site-wide cap covers accepted ratings and warnings together in one window.
Pauses and edits to an active window keep the site-wide counts and cap.
A new window starts with zero accepted actions and the configured default.
The dated Convex override supplies that default on its date in Serbian time. A raised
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

## Central Hall polls

The Central Hall and President’s Office share the same poll controls. Both accept custom cards with optional photos, sitting deputies and preset candidates. **Прикажи картице** displays a draft before voting opens. The prime-minister preset fills in the four candidate cards and the initial LCD announcement. Only one poll can be published at a time. Open polls remain open until paused or finished. A custom LCD message can be set when creating the poll.

Hall votes use the same browser credential and Turnstile identity as Assembly votes, with a separate rolling 60-minute browser and network lock across Hall polls. Vote totals are published every 15 minutes by default. The dashboard can change the interval or publish immediately. Finishing publishes all accepted votes and announces the highest total, including any tied winners.

Choose **Измени** beside the poll selector. **Сачувај питање** updates the selected poll without changing votes. The LCD follows the change when its text matches the previous question.

**Ресетуј гласање** clears published and pending votes for the selected poll, including hidden cards, after confirmation. It preserves the schedule, status and hourly limits in both rooms.

Use **Поново отвори гласање** on a finished poll to continue it with the same votes and hourly locks. This clears the winner announcement, restores the question on the LCD, and removes the previous closing time. Finish the reopened poll manually. Another open or paused poll in the same room must finish first. The Office uses the same action independently.

The Hall listens to the public Convex poll query. Individual votes update private totals, so they do not refresh the public query until publication. The countdowns run in the browser. The dashboard forwards private control requests through Cloudflare Access using the existing `ASSEMBLY_CONTROL_KEY` and `VOTING_ORIGIN`. Deploy the Convex functions before the dashboard Worker and the public site. For a nonstandard Convex domain, set `NEXT_PUBLIC_CONVEX_URL` to the client deployment URL as well as the existing site URL.

The voter sees their own vote added to the card immediately. The browser drops the local addition when the published tally includes it. A minute-by-minute indexed check recovers Hall publications that are at least one minute overdue, and stale scheduled jobs skip a publication that has already moved forward.

For a local integration check, start the local Convex deployment on ports 3210 and 3211, set the existing Turnstile test keys and allow the Next preview origin. Start the local dashboard on port 8788 with the same local control key and a `VOTING_ORIGIN` of `http://127.0.0.1:3211`. Run `tests/e2e/hall-polls.spec.ts` with `HALL_POLLS_INTEGRATION=1` and `PLAYWRIGHT_PORT=3000` against this isolated fixture. The test creates and finishes a poll.

## Page traffic

[Realtime pages](https://analytics.google.com/analytics/web/#/a335039124p567197254/realtime/pages)
shows active users by path, including `/institucije/skupstina` for the directory
and 3D chamber. The public site loads the production GA4 tag after analytics
consent. Keep email redaction and the `q` and `returnTo` query value redaction
rules enabled in the web stream. The Google tag measures the first page load.
The site reports subsequent client-side navigation, so enhanced measurement
stays disabled.

## Deputy messages

When **Пријем порука** is enabled, everyone visiting a deputy's card can read
that deputy's messages, including messages saved before the public history
was introduced. The first reads index existing messages in batches of 100.
The card loads the newest 25 first and offers **Старије поруке** for earlier
pages. Reopening the card fetches the latest page.

The public history request needs no browser credential. It returns a public
message ID, nickname (when present), text and send time. The owner inbox and
its pagination keys stay private. Turning off messages blocks both public
reads and submissions without deleting saved messages.

## Assembly chat

The 3D rooms share the single SQLite-backed AssemblyChat object named assembly.
Deploy the analytics Worker (including migration v2 and the WebSocket route)
before publishing the 3D export. The Access-protected dashboard issues an
opaque, path-scoped HttpOnly chat cookie after verifying the owner. Open or
refresh the dashboard in the same browser. The 3D chat reads the moderator role
when it connects and refreshes the role when the tab regains focus. The chat
credential expires with the verified Access assertion. The moderator menu can
revoke the chat credential separately.

Chat keeps the latest 30 messages visible. New messages push older messages
out of the history. The moderator menu can restore announcements in one batch
with their original displayed times. Enter one line per message in chronological
order, with the time in HH:MM format followed by the text. An exact match for a
retained admin message moves it to the restored position. Avoid logging message
bodies or cookies.

The Разговор section in the dashboard starts or stops posting in every room.
Stopping chat hides the message history. Retained messages reappear when chat
restarts.
The room also enforces one message per minute per guest, including reconnects.
Authenticated moderators are exempt from this cooldown.
Guests are identified by a browser cookie and keep the same assigned number
while they use that identifier. Clearing cookies or switching browsers
can evade restrictions. New restrictions expire automatically. The message
menu offers posting timeouts of 5, 30, and 60 minutes, and a 24-hour ban from
chat. The moderator can lift restrictions early. Monitor Workers requests, Durable Object
duration and SQLite rows read/written, especially during busy sessions.

For local testing run npm run dev -- --port 8787 here and npm run dev -- --hostname
127.0.0.1 --port 3000 in apps/3d. Run node apps/3d/check-chat.mjs from the root.
The loopback Worker bypasses Access for testing. Never publish local.mjs.

## Daily news pins

The dashboard manages collection topics. The feed and homepage
show pin controls when `GET /admin/news-pins` verifies the dashboard owner.
The public `GET /api/news-pins` returns the current Serbian news day and
story IDs only. Writes go through the protected dashboard route and are
rejected if the day changed since the page loaded. The day starts at
06:00 in Europe/Belgrade.

Deploy the dashboard Worker with its new public route before publishing
the site. For local editing run the site on 127.0.0.1:3000 and the local
dashboard on 127.0.0.1:8788. The local entry emulates owner access. Run
the local discussion Worker on port 8787 for popularity totals, as
described in [the discussion guide](../docs/news-discussion.md).

## News collection

Open /admin#news to manage headline rules. The standard and review
groups come from scripts/news-topics.ts. Custom phrases match whole words
after Serbian transliteration. An exclusion wins across groups. The controls
do not change the source list, existing stories, or reader subscriptions.
The preview tests topic matches only. Source validation, deduplication and
editorial review still apply.

Deploy the dashboard Worker first, then the news Worker with the DASHBOARD
binding in scripts/wrangler.jsonc, before enabling the updated hourly job.
The authenticated job reads the saved revision each run and stops on read
failure to avoid publishing excluded topics. Local scans without credentials
use scripts/news-topics.json. Run node news-browser-check.mjs against a fresh
local dashboard to test saving and restoring the initial rules.
