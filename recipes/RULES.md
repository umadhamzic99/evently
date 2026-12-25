# Design rules (Evently redesign)

Test for a good rule: it explains 3 or more things. A field that needs its own special rule is a candidate to cut.

1. **A list gets one message each; a group gets one shared message.**
   Covers: send_email, calendar_block (list = individual guests, group = one guest), personalisation (names only for lists), quota cost (list = N, group = 1), `to: all` (= every list), surveys (own link vs one posted link).
2. **A recipe names things; a registry resolves them.**
   Covers: `do:` (actions), `source:` (lists), template sources (Doc, Gmail draft). Same lookup, same manifest, same form generation. Enforced: pre-flight fails a recipe that names a plugin with no manifest in `plugins/`.
3. **Time is an anchor plus an offset.**
   Covers: steps, sessions, reusable recipes, weekend shifting, late detection.
4. **Recipes say what and when; instances fill in who, where and which day. The most specific value wins.**
   Covers: event types as data, gallery copies, saving an event as a plugin, stepOverrides, roles, capacity override, company defaults.
5. **Nothing is sent unseen. The engine proposes; a human approves unless a step is `auto`. When in doubt it asks.**
   Covers: draft mode, preview, `mode`, `ifLate`, pause, lint failures.
6. **If it is not in the recipe, it does not happen.**
   Covers: calendar blocks, waitlists, surveys, every optional plugin.
7. **Every plugin declares its cost; the planner adds them up before anything runs.**
   Covers: daily email budget, calendar events, the 1,500 cap, group = 1.
8. **The Sheet is the truth; the engine keeps no memory.**
   Covers: 6-minute cut-off, resuming, no double sends, audit log, pause.
9. **Check everything before going live, in one pre-flight.**
   Covers: schema, references (plugins, segments, sessions, roles), placeholders, group/personal rule.

10. **The engine prepares a list, then sends it.**
   Two functions in the engine, not a plugin kind. The first build sends with the hub only (Apps Script sends); the approval screen shows the prepared list (to, subject, html). Sending drafts from your own mailbox, or handing the list to a mail-merge tool, comes later as one option on `send_email`, not a new kind.
   Covers: sending, the approval screen, dry runs.

11. **Plugins connect through shared state in the Sheet. A later step reads what an earlier one recorded.**
   A tracker writes state (`responded`); a `pending` list reads it; a normal step sends to that list. A "loop" is just steps over time, with no loop feature. A plugin declares what it `reads` and `writes`, and pre-flight blocks a recipe whose reads have no writer installed.
   Covers: survey reminders now. Parked (`parked/`): reply and bounce tracking. Later: "didn't attend" follow-ups once attendance exists (build 2).

12. **Who is in is computed from the rows.**
   Status (registered, waitlisted, cancelled) is a pure function of the registration rows and the capacity: first N valid rows by time are in, the rest wait in order, duplicates by email count once, a cancel is a row. Promotion is a recomputation, not an action. A registration list has three fixed messages (`registered`, `waitlisted`, `promoted`), reviewed once at go-live and then sent automatically.
   Covers: capacity, FIFO waitlist, promotion, duplicates, cancellations, sign-up confirmations.

## Cuts applied (2026-12-16)
- The old `delivery` send-limits block (a company/step field) removed. Send limits come from rules 7 and 8. (Not to be confused with a delivery plugin kind: that is not built either, see rule 10.)
- `onWeekend` removed. Derived: a step before its anchor moves earlier, after moves later, on the anchor stays. Company switch `avoidNonWorkingDays` in company.json (weekends plus holidays).
- `mode` is now `auto` or `approve` only.
- `ifLate` is now just `ask | send | skip`. The grace period is one company value (`graceHours`).
- `extends` removed until a second recipe needs it.
- check.py, lint.py and preview.py are now one `preflight.py`.
- No `send_survey` action: a survey is an email with a link, so `send_email` and rule 1 cover it. Identified surveys and follow-ups are plugins (rule 11).

- 2026-12-16, five more cuts (see DECISIONS.md "Cuts applied"): checklist and `waitFor`; attendance (build 2); reply tracker (parked); the delivery plugin kind; dead manifest fields.

Known gaps: multi-time-zone audiences; holiday import from a Google calendar.

Placeholders: `{{Column Header}}` fills from the list the step sends to (rule 1); dotted names (`event.*`, `session.*`, `role.*`) are system values.
