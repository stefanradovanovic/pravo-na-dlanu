---
name: politicka-hronologija
description: Research Serbian political events since the latest entry in the Pravo na dlanu timeline, or over a requested period, and present the full set of sourced candidates for the editor to choose from.
---

# Политичка хронологија

## Find the interval

Read the accepted entries in `content/political-timeline.json`, the source of the public `/vesti` page. Its ISO date keys are event dates. Use the latest **event date**, including any accepted local additions. A conversation mockup, election archive, article publication date, Git timestamp or previous research run does not establish the cutoff. If the file cannot be read, recover the interval from the public page or report the gap.

Scan from the beginning of that date through today in Europe/Belgrade, both days inclusive. Multiple events can share the last recorded day. Compare each finding with the actual entries for that date. An explicit date range takes precedence. For an empty or as-yet unbuilt chronology, use the first day of the current Belgrade calendar month unless the editor specified a starting date. State the interval and how its start was chosen. A research run by itself never advances the timeline.

When an editor adds a newer event during a catch-up, retain the original start date until you finish checking the interval. A single addition does not establish coverage of the intervening days. In the review, account for each day, including days with no verified candidates and the local cutoff time for a partial day.

## Find every worthwhile candidate

Use the [source directory](references/sources.md) for each scan. Work across the entire interval. For a long gap, search week by week and combine the results. Check national institutional records, national reporting from different newsrooms, independent investigations and civic monitoring, and regional reporting. Follow leads to the responsible local body, court, organization or original document. Search in Serbian Cyrillic and Latin, including personal names and institution abbreviations. Revisit known proceedings for later decisions, corrections and outcomes.

On every scan, check the Studentska lista website and dated posts from the student movement's own social accounts in the source directory. Look for candidate announcements, withdrawals, public addresses, calls for gatherings and reports from the scene. Trace reposts to the original speaker and link the specific post. If the platform blocks access, look for a dated embed or a recording and corroborate it with reporting. Offer a public nomination on its announcement date. Signature collection, submission and an election commission decision are separate developments when evidenced.

Ask what happened that someone might want to recall months later. Include consequential decisions, votes, appointments, resignations, shifts in political alliances, protests, public-interest investigations, local developments and judicial steps involving public power. Include credible borderline choices and explain their significance so the editor decides. Apply the same test across parties, incumbents, opposition and civic actors. Routine publicity and repetitions of a position need a specific new development to qualify. There is no top-N list, per-day cap, party quota or minimum number of events.

Check politically significant arrests on every run. Search police and prosecutor releases, court decisions, investigative outlets and local reports throughout the interval. Include every sourced candidate involving public office, public funds, elections, policing of protests or another documented public-interest connection. Search by name and office as well as terms such as „ухапшен“, „задржавање“, „притвор“, „пуштен“ and their Latin equivalents. Follow the case through release, changed measures, charges, dismissal or acquittal. Verify the action and its date before offering each distinct development under the usual date heading. Distinguish an arrest warrant, a completed arrest, police custody and court-ordered detention. Attribute the suspected offense to the responsible authority and keep separate proceedings involving the same person distinct.

If the editor flags a missed earlier arrest, check that case from its first reported action even when it predates the normal cutoff. Compare related developments with the accepted timeline and the editor's existing candidate numbers. Report other verified omissions for selection. If a scan finds no new qualifying arrest-related developments, say so and identify material source gaps.

For major political days, also ask what people watching or taking part would remember. Search contemporary live blogs, local dispatches, photo essays and footage for marches, vigils, celebrations, walkouts, public concessions and other civic responses. A documented gathering can merit its own candidate before any institution acts. Give the location and one observed detail that distinguishes it. Check the local time of the scene when coverage crosses midnight.

On election night, identify whose sample, projection or partial count indicated the outcome and what was known at the time. A concession and a street celebration can each be news. Keep later commission figures on the dates they were released. For example, a review of 25 October 2026 should surface election-night estimates and the celebrations as selectable developments even if polling day is already listed.

Open the underlying evidence. Seek corroboration across independent sources for disputed accounts, allegations and consequential details. Link a primary record when available and original reporting where it adds evidence, context or a material response. A single authoritative vote tally can establish its own result. Reprints of one dispatch count as one source. Record a documented office, role or relationship when relevant. Attribute claims and distinguish a complaint, a prosecutor's request, a court order, a judgment and an appeal. Use the date of the action. If a newly published investigation exposes earlier conduct, date the disclosure and identify the earlier period in the text.

Merge coverage of the same action across outlets and with existing entries. Keep distinct actions on the same date separately selectable, including successive steps in one proceeding. Surface material corrections to existing entries explicitly. If the editor deferred an item from an earlier review, carry it forward under its original date even if newer entries have since been accepted. Honor explicit declines for an unchanged event. A later development can earn a new entry.

## Hand the choice to the editor

Present every candidate in the chat, in Serbian Cyrillic, newest day first, under **date headings only**. Give each candidate a selection ID unique across the whole review, a factual headline, one or two sentences explaining what happened and why it merits inclusion, and direct evidence links. Where the exact order within a day is unknown, leave the time unspecified. For a long interval, show every ID and headline in the chat and link a date-grouped review document with the evidence and explanations. If recommending particular events, refer to their IDs after presenting the full list. Keep IDs stable across follow-ups so the editor can select any entry.

If a consequential lead still needs verification, state what remains unresolved beside it and mark it **За проверу**. Keep unsupported personal accusations out of candidate headlines. Report material source or date gaps, including partial coverage of today. A scan with zero eligible findings may end with that result.

Invite selection by ID, for example „Уврсти 2, 5 и 8“ or „Уврсти све потврђене“. End the discovery run at that choice. Apply only the editor's selected entries when asked to update the timeline.

Append each accepted headline to its date with a `sources` array of descriptive Serbian Cyrillic labels and direct URLs. Include `reportedAt` (HH:mm, Europe/Belgrade) when a linked source timestamps that report on the event date. For live blogs, use the timestamp of the individual update. Leave it absent when only the date is established or the source was published on another day.

## Resume after missed runs

For scheduled reviews, include every missed calendar day through now in Europe/Belgrade. Start on the earliest of the usual accepted-event cutoff, the last partially checked date, the first day after the last fully checked date and any unresolved earlier gap. Record fully checked dates, empty days, partial-day cutoffs and unresolved gaps in the review. A later accepted story never closes a gap.

After explicit editorial selection, keep the news change confined to `content/political-timeline.json`. Validate it with `npx tsx --test tests/vesti.test.ts` and follow the independent publishing instructions in `docs/hosting.md`. Research alone never authorizes publication.
