# Evently redesign: decisions so far (2026-12-16)

1. Event types are data ("recipes"), not code. Replaces the hard-coded EventTypeSlug union and EVENT_TYPE_REGISTRY.
2. One canonical JSON shape. Form UI is the main editor; Sheet and Drive JSON are import/export adapters (Sheet adapter only if asked for).
3. Hard cap: 1,500 attendees (daily email quota). Verify the current Workspace quota for your domain.
4. Everything optional is a plugin. Attendance is a swappable check-in method: self_scan, staff_lookup, signed_qr, or none (omit the block).
5. Plugin manifests declare settings (drives the form), required scopes (shown at install), and quota cost (drives the daily budget planner).
6. Code plugins: ADMINS ONLY to install. Recipes (data) can be shared by anyone.

## Untested assumptions
- Apps Script send speed vs the 6-minute limit (plan: tick every 15 min, ~4.5 min budget, per-row sent state).
- Web app returns the signed-in user's email for self_scan in the company domain.
- Calendar quotas for one shared event with a large guest list.
- Program structure in program.json is invented, not the real program.

## Desk research (2026-12-16, from Google docs and forums; not tested)
- CONFIRMED in docs: Workspace 1,500 email recipients/day (consumer 100), 6 min/execution, 30 simultaneous executions, MailApp.getRemainingDailyQuota() exists.
- REPORTED, verify: a separate 2,000/day limit for same-domain recipients.
- NOT FOUND: send speed per minute, triggers-per-user limit, CalendarApp events/day.
- LIKELY: self_scan works with executeAs USER_ACCESSING + access DOMAIN; must handle empty email.
- Calendar API Standard Tier: 5,000 requests/day per project; tier rules change 2026-11-24 and 2027-04-01. One shared event, not 1,500 invites.

## Read directly from Google's Apps Script quota page (2026-12-16)
Consumer / Workspace:
- Calendar events created: 5,000 / 10,000 per day
- Email recipients per day: 100 / 1,500; within own domain: 100 / 2,000
- Email recipients per MESSAGE: 50
- Triggers: 20 per user per script (confirmed)
- Triggers total runtime: 90 min / 6 hr per day (idle ticks must stay cheap)
- Script runtime 6 min; 30 simultaneous executions per user
Still unverified: whether one email to a group alias costs 1 or group-size quota (test in speed-test.gs, with a small group); max guests per event.
Calendar rule: one event per session, guests = segments, group segments added as a single guest. No per-person events and no 1:1 plugin (use Google booking links).

## Speed test result (2026-12-16, a Workspace account, 20 plain emails to self)
- 0.16 s per email; 1,500 would take ~3.9 min raw; quota used 20 of 20 expected.
- Caveats: self-to-self, plain text, no Sheet reads/writes, no templating. Real runs will be slower.
- Design: stop by TIME (about 4.5 min), not by batch count. Keep per-row sent state anyway.
- Group-alias quota cost: NOT yet tested.

## Group test result (2026-12-16)
- Second run: 0.12 s/email (1,500 ~ 2.9 min). One email to a small test group (2-3 people) cost 1 quota.
- Rule: a group segment gets ONE message (cost 1, no personalisation); a registration segment gets one message per person. Same rule as calendar_block.
- Caveat: tested with a small group only. Re-check with the real global alias via getRemainingDailyQuota() before relying on it for company-wide sends.

## Control model (2026-12-16)
- Events start as DRAFT: nothing runs. Going live shows a preview of everything scheduled.
- Step fields: mode (default APPROVE; auto and manual optional), ifLate {action ask|send|skip, graceHours}, waitFor [checklist ids].
- Default for emails to people is approve for v1; relax later. graceHours default 24 is a placeholder.
- Every engine action is logged; each event has a pause switch.
- check.py cross-checks segments, waitFor and session references in recipes.

## Event instance (2026-12-16)
- Recipe = template; instance = one real run (dates, times, places, roles->people, per-step overrides, checklistDone). Engine freezes a recipe copy at go-live.
- instance.schema.json, instances/program-cohort-4.json, preview.py (shows a dated schedule and what each step would do; sends nothing).
- FOUND: remind-w2 lands on a Sunday. Need a business-days rule (e.g. step option `weekdays: true` that moves to the previous working day).

- Added step option onWeekend (keep|before|after, default keep). Public holidays NOT handled.

## Email templates (2026-12-16)
- Placeholders: {{namespace.field}}. Namespaces: person.* (firstName, lastName, email built in; other person.X = a column the Sheet must have), event.name/start/end, session.<id>.date/time/location, role.<role>.
- Unknown placeholder, or a personal field in a step that goes to a group segment, is a lint ERROR and blocks the step (never send a literal "{{firstName}}").
- lint.py also reports which Sheet columns a recipe needs: feeds the Sheet layout step. Program needs: leaderName.
- Template storage in real use: NOT DECIDED. Prototype uses templates/*.txt (first line "Subject: ..."). Candidates: Google Doc per template, Gmail draft (Google's own mail-merge sample does this with {{Column}} placeholders), or a Templates tab.
- OPEN: conference save-the-date goes to 'all' which includes the volunteers group, so it cannot use person.firstName.

- DECIDED: conference save-the-date has no names (one shared wording for all segments). Split-step option rejected as too complex.

## Audience sources are plugins (2026-12-16, correction)
- Rule (the owner): a step to a GROUP ADDRESS has no names; a step to a LIST of individual emails is personalised. No mixed-group edge cases.
- Segment `source` = an audience plugin: registration | sheet_list | group_address (new plugin kind "source").
- `to: all` means every list segment; groups must be named explicitly.
- Conference: speakers and volunteers are lists (personalised); a company-wide alias is a group (company-announce, no names). Earlier 'save-the-date has no names' decision is reversed.
- Working style: design thoroughly first, then one session to build the Sheet and find problems together.

## Six cuts applied (2026-12-16)
See RULES.md. Company-wide defaults live in company.json (avoidWeekends, graceHours). Run: python preflight.py recipe.json [instance.json] [--today YYYY-MM-DD].
Earlier notes mentioning delivery, onWeekend, mode manual, graceHours per step, check.py, lint.py or preview.py are superseded.

## Template storage (proposed 2026-12-16, awaiting the owner's yes)
- Rule: one template = one Google Doc. First line "Subject: ..."; body uses {{namespace.field}} placeholders.
- A Templates tab maps id -> Doc link; recipes only say `template: "id"`.
- Read live at send time (fixing a typo fixes future sends); the approval screen shows the final rendered email, so what you approve is exactly what goes out.
- Engine fetches each template once per run, not per recipient.
- Export route: Drive API files.export as text/html (official). Needs a real test: template-test.gs (formatting, link, IMAGE survival).
- preflight.py now also flags stray braces (a placeholder split by formatting).
- Rejected: Gmail drafts (private to one mailbox, trigger-run issues reported); plain text in a Sheet (no formatting).

## Template storage, revised (2026-12-16, the owner's idea)
- Template SOURCE is a plugin (rule 2). Contract: every source returns {subject, html} (+ inline images); the engine fills placeholders. Templates tab: id | source | ref.
- Sources: google_doc (shareable, reviewable), gmail_draft (Gmail layouts/branding; subject "[template] id"; drafts live in the running mailbox only; needs the FULL Gmail scope, shown at install), later: a "template manager" in the hub that creates a Doc/draft from a branded starter and previews it with sample data. Do NOT build a WYSIWYG editor.
- Official Google sample silently blanks unknown placeholders; ours blocks them in pre-flight.
- OPEN: how a shared Program layout is made available to everyone. No native Gmail "share draft by link" found. Test with draft-test.gs and template-test.gs.

## Delivery and a mail-merge add-on (2026-12-16)
- the owner's Program flow today: a mail-merge add-on over a Gmail draft template (visual layout), one row at a time, human sends. Works well; do not recreate it.
- Rule 10 added: engine prepares, a delivery plugin delivers (hub_send | gmail_drafts | handoff).
- No public a mail-merge add-on API found, so 'handoff' = prepared list tab plus a reminder, not an automatic trigger. a mail-merge add-on has opens/clicks/replies tracking and follow-ups (per its own listing); hub does NOT try to match those.
- Unverified: whether creating Gmail drafts counts against email quotas.
- PROPOSED: placeholders = {{Column Header}} (a mail-merge add-on and Google sample convention) for person data; dotted names (event.*, session.*, role.*) stay for system values. Awaiting the owner's yes.

## Replicating a mail-merge add-on natively: desk research (2026-12-16, not tested)
- Merge from a Gmail draft: Google's official sample does it (inline images and attachments handled). Base to adapt; licence not checked.
- Scheduling: our tick does it, relative to event dates (a mail-merge add-on schedules absolute sends).
- Replies: store Message-ID and threadId at send time; a trigger compares In-Reply-To/References headers (labnol describes this). Limits: forwards start new threads and are missed; auto-replies must be filtered.
- Bounces: search the mailbox for "Undeliverable" / mailer-daemon messages and mark the row. Approximate.
- Opens: tracking pixel served by an Apps Script web app that must be public ("Anyone, even anonymous"). Counts are unreliable (image proxies). Privacy concern for internal staff events (GDPR / works council). PROPOSED: do not build.
- Gotcha (unverified): GmailApp.sendEmail does not return message/thread ids; capturing them needs a follow-up search or the Gmail advanced service.
- Existing open source to read first: Piping/Google-Sheets-Unlimited-Mail-Merge (labels + reply tracking), ttsukagoshi/mail-merge-for-gmail.
- PROPOSED v1 tracking: replied + bounced columns, written by an optional plugin on the tick (rule 6: omit = off).

## Tracking decision (2026-12-16)
- v1 tracks replies and bounces only (optional plugin, writes replied / bounced columns; omit = off).
- Open tracking: NOT in v1. Later as an optional plugin. Before building: IT sign-off for a public web endpoint, and a privacy check (GDPR / works council) because it tracks staff email behaviour.

## Placeholder style (2026-12-16) - supersedes the person.* convention above
- {{Column Header}} = the column of that name in the list the step sends to (a mail-merge add-on and Google-sample convention, so existing a mail-merge add-on templates work unchanged). Same rule for registrations, volunteers, speakers, any list.
- System values stay dotted: {{event.name}}, {{event.start}}, {{event.end}}, {{session.<id>.date|time|location}}, {{role.<role>}}. Column headers therefore cannot contain a dot.
- Group address steps: any bare {{Column}} is an error (no names), unchanged.
- Pre-flight output "Sheet columns needed" = the bare placeholders: these become required headers in the Sheet layout.

## Surveys (2026-12-16)
- A survey is an email with a link. There is NO send_survey action: surveys use send_email, so rule 1 (list = one each, group = one shared) and every send control apply for free.
- Recipe declares surveys: [{id, form, anonymous}]. Templates use {{survey.<id>}} (system value).
- Each event gets its OWN COPY of the master form at go-live (fresh responses per event; same copy-on-write idea as the gallery). Responses land in the form's linked Sheet; the hub shows response rate = rows / list size.
- anonymous (DEFAULT, proposed): same link for all, no per-person tracking, no reminders to non-responders. identified: prefilled personal link, so the hub can remind only people who have not responded. Prefill mechanics NOT checked.
- Reason for anonymous default: staff feedback, privacy (same concern as open tracking).

## Survey default flipped (2026-12-16, the owner's decision)
- Surveys are IDENTIFIED by default (anonymous: false). Personal prefilled link; hub can remind only people who have not responded. Set `anonymous: true` per survey where it matters.
- Consequences to handle: tell respondents the survey is not anonymous (a line in the template); prefilled links in Google Forms are NOT yet verified; keep the privacy check in mind for sensitive surveys.

## Identified surveys and follow-ups are plugins (2026-12-16, the owner's decision; supersedes the 'identified by default' flip)
- Core: anonymous surveys (same link for all, response rate only).
- Plugin identified_surveys (kind tracker, writes 'responded'): personal prefilled link; per survey `identified: true`.
- Plugin reply_tracker (tracker, writes 'replied','bounced').
- Plugin pending (source, reads 'responded','replied'): derived list = base list minus people who did the thing. `to: all` never includes it, so nobody is emailed twice by accident.
- New manifest fields: reads, writes. Pre-flight fails a recipe whose reads have no installed writer.
- Demo: program.json survey-w2-reminder goes to feedback-pending 4 days after Workshop 2 (moved to Monday by the weekend rule).
- Still unverified: Forms prefilled links; matching responses by email.

## Time zones and holidays (2026-12-16)
- One time zone per event: instance.timezone, default company.json timezone (rule 4). Every time in a recipe/instance is wall-clock in that zone.
- The tick compares wall-clock to wall-clock: it formats 'now' in the event's zone (Utilities.formatDate) and never relies on the trigger's own zone (community reports trigger-zone bugs). Calendar times are built with Utilities.parseDate(text, zone, pattern). DST only matters in the missing/repeated hour, so avoid steps at 02:00-03:00.
- Limit: one local time for everybody. A 09:00 London email reaches New York at 03:00. Multi-zone audiences are out of scope.
- Non-working days = weekends + holidays, same direction rule as before (before the anchor -> earlier, after -> later, skipping repeated non-working days). company.json: avoidNonWorkingDays, holidays (sample entries: Good Friday and Easter Monday 2027, London).
- Real holidays: a Holidays tab in the Sheet (Date, Name), admin-maintained, region-correct. Later option: import from a Google holiday calendar. Not verified: the calendar id (en.german.official#holiday@group.v.calendar.google.com per a community gist), whether it must be subscribed first, and regional (London vs Bavaria) coverage.
- Unverified: Utilities.parseDate / formatDate behaviour in practice. Add to the first-build tests.

## Storage of recipes and instances (PROPOSED 2026-12-16, awaiting the owner's yes)
- Rule: one hub = one Google Sheet. Config (recipes, event config) and state live in the same workbook; the script is container-bound, so "File > Make a copy" installs a whole hub (Sheet + script + tabs) with no clasp.
- Canonical JSON is stored as text in a Config tab: one row per recipe and per event (id | kind | json | updatedAt | updatedBy). The form UI reads and writes it; Export/Import buttons move JSON to and from Drive files (that is the "choose your format" answer). A grid view of steps as rows is a possible later adapter.
- Built-in recipes (the gallery) and plugin manifests ship inside the script, read-only. "Use this" copies a recipe into the Config tab (rule 4). Plugin enabled/disabled and settings live in the Config tab; editing plugin CODE needs script access, so it is admin-only by construction.
- Writes take a lock (LockService). Hand-edited invalid JSON: pre-flight refuses to take the event live, and the tick skips and alerts, never guesses.
- Alternatives rejected: Drive JSON files (separate permissions, more scopes, no atomic link to state); Script Properties (about 9 KB per value, hidden from users).
- Unverified: the 50,000-character cell limit (a recipe is a few KB; long session lists should be imported from a Sheet range); how script updates reach copies (a shared Apps Script library is the likely answer, later).

## Storage questions researched (2026-12-16)
- Cell limit: 50,000 characters per cell (several sources; Google's help page itself not retrieved). Total cells per spreadsheet now 20 million (Workspace Updates, 10 Sept 2026, rolling out). A recipe is a few KB: fine.
- Copying a Sheet copies its bound script; the copier becomes owner. INSTALLABLE TRIGGERS ARE NOT COPIED and authorisation must be redone (forum reports + docs). Our design has exactly ONE trigger (the tick), so the hub needs one menu item "Evently > Set up" that authorises and creates it.
- Drive JSON vs Sheet read speed: no benchmark found. Google's guidance is batch reads/writes and cache. Both are milliseconds against a 6-minute run and a 15-minute tick; not a deciding factor. Time both in the first build if curious.
- Libraries (official guide): reusable script project; consumers pin a VERSION or follow HEAD (docs: HEAD is for testing, not production). Slower startup, noticeable in UIs with many google.script.run calls. Consumers need at least view access; revoking access breaks them. Triggers must be created in the consuming script, not the library. Shared with the consumer: Gmail, MailApp, the active Sheet. NOT shared (the library's own copy): Script/Document Properties, Cache, Locks, HTML files. Consequence: never keep hub config in properties; keep it in the Sheet (already the rule).
- Not found: whether a new library version reaches all consumers automatically (it does not look like it: each consumer chooses its version), and what happens to installed triggers on a version change.
- DECISION DIRECTION: one hub = one Sheet with a bound script and a one-click Set up. Library = later, once a second hub exists. Build "library-ready": a thin shell (menu, trigger, UI glue) calling engine functions that take the spreadsheet as an argument.
- New first-build tests: copy a hub into a second account and run Set up; library version bump with an installed trigger; (optional) time Drive vs Sheet config reads.

## DECIDED (2026-12-16, the owner): storage
- One hub = one Google Sheet. Recipes and event config as JSON in a Config tab; state in its own tabs; container-bound script; one-click "Evently > Set up" creates the single tick trigger.
- Library LATER, once a second hub exists. Build library-ready: thin shell (menu, trigger, UI glue) calling engine functions that take the spreadsheet as an argument. No hub config in Script/Document Properties.
- REVIEW.md gap 1 (where recipes and instances live) is closed. Next: Sheet layout, including the config-vs-state split for events.

## Registration intake (PROPOSED 2026-12-16)
- Two ways in, both existing sources: self sign-up (`registration`: a Google Form copied per event, same mechanism as surveys) or nominated people (`sheet_list`, e.g. Program).
- Form responses go to a tab in the hub Sheet via FormApp setDestination (method exists per the Forms reference; behaviour with an existing Sheet to be tested). That tab is an INBOX. The tick imports new rows into the hub's Registrations tab (key = email). Registrations is the truth. No onFormSubmit trigger: still exactly one trigger. Cost: up to 15 minutes of delay.
- Identity: collect VERIFIED email (needs Google sign-in; Forms docs say verified requires sign-in). Whether it can be limited to the company domain: not confirmed.
- PROPOSED RULE 12: who is in is COMPUTED from the rows. Status (registered, waitlisted, cancelled) is a pure function of rows plus capacity: first N valid rows by timestamp are registered, the rest waitlisted in order; duplicates by email: first row wins; a cancel is a row (a small cancel Form linked in the confirmation email, or the organiser marks the row). Promotion on cancel is just a recomputation, so there is no promote action and no race.
- PROPOSED extension of rule 3: per-person anchors. A step can anchor on a person's own event, e.g. `registered+0m` (confirmation) or `promoted+0m` (you are off the waitlist). The tick sends it per person once due; the sent flag is per (step, person).
- Cuts proposed: `audience.waitlist.promotion` (automatic only in v1), anti slot-hoarding from the old repo.
- Capacity: a Form cannot enforce it. The hub computes status; with waitlist off, extra people get a 'full' message instead of a queue. Closing the form at capacity (setAcceptingResponses) happens on the tick, so a few over-capacity sign-ups are possible and are handled by the computed status.
- Unverified: setDestination into the hub Sheet; makeCopy keeps form settings; verified email within the domain.

## HR system source and scale (2026-12-16, the owner's idea)
- New source plugin `hris_report` (any HR system with a report URL): who should be invited, with attributes (name, team, manager) that fill placeholders (the Program `Leader name` could come from the manager field). Manifest: plugins/hris-report.json. Added to the recipe segment `source` list.
- SNAPSHOT RULE: the list is fetched when the event goes live (and on request / daily if chosen) and written to a tab. The tick NEVER calls the HR system (rule 8; avoids slowness and UrlFetch quotas).
- Credentials: stored as a Script Property by an admin; config only holds the property's NAME. Never in the Config tab (editors can read it).
- Invite-only registration (idea): a sign-up counts only if the verified email is on the invite list; others are shown as 'not invited'.
- Privacy: HR data in a Sheet is personal data. Keep only the columns the templates need; purge after the event (the old repo had a 12-month retention idea). Check with the people/legal team.
- Not verified: how the HR system reports are exposed to scripts at this company (report-as-a-service URL, credentials), UrlFetch quotas, and the report's size/speed.
- Scale design (estimates, untested): one tab per live event (registrations and inbox), archive finished events out of the working tabs; the tick reads only LIVE events, in priority order, and stops at its time budget. 100 events x 1,500 rows x 10 columns is about 1.5M cells, well under 20M. Add to first-build tests: tick time with 10 live events of 1,500 rows.
- Per-person timing, revised recommendation: instead of per-person anchors, give the registration source three fixed message settings: registered, waitlisted, promoted (each a template id). No new timing concept. Reviewed once at go-live, then sent automatically.

## DECIDED (2026-12-16, the owner): sign-up messages are three settings
- A `registration` list has `messages: {registered, waitlisted, promoted}` (template ids). No per-person timing anchors; rule 3 is unchanged.
- Reviewed once at go-live, then sent automatically per person (approving each is not realistic).
- Rule 12 (status is computed from rows) added to RULES.md. Cuts: `waitlist.promotion`, old anti-hoarding logic (not yet removed from the schema).
- Pre-flight lints these templates like steps, and prints them as 'on sign-up' lines in the preview. Sample: conference-1500.json attendees.

- DONE (2026-12-16): waitlist.promotion removed from the schema and both recipes. waitlist is now just {enabled}.


## Cuts applied (2026-12-16, the owner approved all five from SIMPLIFY.md; supersedes older sections where they differ)
1. Checklist and `waitFor` removed (recipe `checklist`, step `waitFor`, instance `checklistDone`). Roles now come only from the instance `roles` map: pre-flight checks `{{role.x}}` against it (no instance given = not checked; instance without that role = error). A free-text step `note` is the cheap replacement if wanted later; to-dos live in a normal Sheet tab or Asana.
2. Attendance and check-in = BUILD 2. Removed the recipe `attendance` block, the `checkin` plugin kind and `requires.webApp`. `self-scan.json` moved to `parked/`; `staff_lookup` and `signed_qr` were never built. First build has no web app, so first-build test 2 (signed-in email) is out and the web-app deployment step leaves Set up. When build 2 starts: design the attendance log columns first (REVIEW gap 3); then "didn't attend" follow-ups can use `pending`.
3. Follow-ups = the survey chain only (`identified_surveys` + `pending`). `reply_tracker` moved to `parked/`; the `replied` and `bounced` columns and `waitingFor: reply.<step>` are parked. `pending` reads `responded` only. First-build test 5 (message and thread ids) is out.
4. No `delivery` plugin kind (`hub_send`, `gmail_drafts`, `handoff` are not built). The first build sends with the hub only. Later: one option on `send_email` (for example `send: drafts`). Rule 10 is now a build note. First-build tests 4 and 6 (Gmail draft layout, draft quota) only matter if `gmail_draft` as a template source is kept.
5. Dead manifest fields removed from `plugin.schema.json` and all manifests: `emits`, `listensTo`, `author`, `resumable`. `cost` stays in the schema but only `send_email` and `calendar_block` set it (rule 7).
Also: rule 2 is now enforced. Pre-flight fails when a step's `do` or a segment's `source` has no manifest in `plugins/` (`registration` is built in). The schema no longer hard-codes the source names. As a result `parked/` is not installed.
Superseded: the "Delivery and a mail-merge add-on" rule 10 line; the "Tracking decision" (replies and bounces in v1); "Identified surveys..." lines about `reply_tracker` and `replied`; control-model `waitFor`; decision 4's check-in methods; the checklist/checklistDone mention under "Event instance".
