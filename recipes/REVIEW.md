# Review of the rules (2026-12-16; updated after the five cuts, see DECISIONS.md "Cuts applied")

Now 12 rules (this file said 11). Open items below marked CLOSED or PARKED were settled by the cuts.

## Scorecard
| Rule | Verdict | Note |
|---|---|---|
| 1 list = one each, group = one shared | Strong | Explains email, calendar, names, cost, `to: all`, surveys |
| 3 time = anchor + offset | Strong | Steps, sessions, weekends, holidays, lateness |
| 4 recipe vs instance, most specific wins | Strong | Also company defaults, gallery copies, roles |
| 5 nothing sent unseen | Strong | draft, preview, mode, ifLate, pause |
| 8 the Sheet is the truth | Strong, but see gap 1 and 2 | |
| 2 recipe names, registry resolves | Good | Plugin kinds: 4 (action, source, template, tracker); no delivery kind. Now enforced by pre-flight |
| 11 plugins connect via shared state | Good, new | Tested only in pre-flight |
| 7 declared costs | Good, unbuilt | Planner not designed |
| 10 engine prepares, then sends | Now a build note | No delivery kind; first build sends with the hub |
| 9 pre-flight | Process, not design | Keep, it enforces the others |
| 6 not in recipe = doesn't happen | Weak | A principle, true of any config. Fold into rule 2. |

## Problems found
1. (CLOSED by cut 4: no delivery kind; send drafts later as an option on `send_email`.) Rule 10 had no home: no recipe or company field says which delivery plugin is used, and hub_send / gmail_drafts / handoff have no manifests. Proposal: company.json `delivery` default, step-level override (rule 4). Also unclear how `mode: approve` relates to gmail_drafts (the draft IS the approval?).
2. Instances mix config and state. `status` changes (`checklistDone` is gone, cut 1) while running, so by rule 8 they belong in the Sheet, not in the instance file.
3. Unused fields: `registrationDeadline` and the `deadline` anchor are used by no recipe. Per the two-uses principle, cut or justify.
4. DECISIONS.md is a log with several superseded sections (survey default flipped twice, template storage proposed then revised). Before the setup session, write one short current-state SPEC.md.
5. Plugin kinds: 4 now (checkin parked with attendance). Could be two ideas: slot plugins (named in a recipe) and trackers (run by the tick, write state).

## Missing pieces (never designed in this redesign)
1. (CLOSED: one Sheet, JSON in a Config tab) WHERE RECIPES AND INSTANCES LIVE in Apps Script (Drive JSON, a Sheet tab, script properties). The "format" question from the start (JSON vs Sheet vs form) is only half answered: canonical JSON, storage undecided. Needed BEFORE the Sheet layout.
2. (PARTLY CLOSED: form or list, computed status, three messages; cancel form and import still to build) Registration intake: how people get into the Registrations list (a Google Form? a link?), cancellations, and the waitlist from the original repo (capacity and waitlist fields exist, nothing implements them).
3. (PARKED to build 2, cut 2) Attendance log: self_scan has a manifest (in `parked/`), but the log columns and the `attended` state (which would feed pending lists, e.g. no-shows) are not designed.
4. Roles and permissions beyond "admins install plugins" (organiser approves, volunteer scans, from the original RBAC).
5. Audit log: named in rule 8, columns not designed.

## First-build tests (all unverified)
1. Forms prefilled links for a copied form; match responses by email
2. (OUT of first build, cut 2) Web app returns the signed-in user's email on the company domain (self_scan)
3. Google Doc export keeps images (template-test.gs)
4. Gmail draft with layout and images (draft-test.gs); can another admin's mailbox read it?
5. (OUT, cut 3) Can the engine capture message and thread ids after GmailApp.sendEmail?
6. (OUT of sending, cut 4) Does creating Gmail drafts count against email quota?
7. Utilities.parseDate / formatDate with the event time zone
8. A group send to the real company-wide alias costs 1 quota (tested with a small group only)
9. Holiday calendar import (id, subscription, regional coverage), only if wanted
