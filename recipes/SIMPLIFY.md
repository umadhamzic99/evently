# Simplify audit (2026-12-16)

Lens: the "repo" is a design (12 rules, 3 schemas, 11 plugin manifests, 2 recipes, 1 instance, `preflight.py`). Nothing is cut yet. the owner decides.
Evidence = what I found by reading every file and searching them for each field name. "Nothing reads it" means: no recipe, instance, manifest, template or line of `preflight.py` uses it.
I ran the checks first: `preflight.py --selftest` passes, and `program.json` + `program-cohort-4.json` pass.

## Headline: 5 cuts, biggest first

### 1. Checklist and `waitFor`
- **(a) What:** remove the recipe `checklist` block (id, title, owner, due), the step field `waitFor`, and the instance field `checklistDone`.
- **(b) Evidence:** `due` is read by nothing. 2 of the 4 checklist items (`badges`, `signage`) gate nothing. The 2 `waitFor` uses (`rooms`, `venue`) are on steps that are already `approve` by default, so a person has to click OK anyway. `checklistDone` is state stored in a config file (REVIEW problem 2). Rule 3 says the checklist covers "due dates", but no date is ever computed for it.
- **(c) What breaks:** (1) Nobody is blocked from approving "block-kickoff" before the rooms are booked. Cheap replacement if you want it: a free-text `note` on the step, shown on the approval screen ("Check rooms are booked"). (2) `preflight.py` line 78 builds the list of known roles from checklist owners. Without a checklist, `{{role.organiser}}` in 4 templates would be rejected. Roles must then come from the instance (`roles`) instead. (3) Hub users lose a to-do list. Use a normal Sheet tab or Asana.
- **(d) Saving:** 7 schema properties (`checklist`, its 4 fields, `waitFor`, `checklistDone`); 5 lines in `preflight.py`; 4 example items and 2 `waitFor`s; one whole idea in the picture ("human holds": 6 knobs to 5).

### 2. Attendance and check-in: second build, not first
- **(a) What:** leave out the `attendance` block, the `checkin` plugin kind and `self_scan` for the first build. Keep them as "build 2".
- **(b) Evidence:** nothing reads the attendance log: no list, step or rule uses `attended` (REVIEW gap 3: the columns were never designed). Of 3 methods in the schema, only `self_scan` has a manifest. Program, your main example, uses `staff_lookup`, which has no manifest, and `signed_qr` is used nowhere. It is the only feature that needs a web app, a second way into the script besides the 15-minute tick. It carries first-build test 2.
- **(c) What breaks:** no QR check-in on day one. This was a headline feature of the original repo, so this is your call. Nothing else depends on it today.
- **(d) Saving:** 1 plugin kind (5 to 4), 1 manifest, 3 schema properties (`attendance`, `method`, `perSession`), `requires.webApp`, 1 unverified test, the web-app deployment step in Set up.

### 3. Follow-ups: build the survey chain only
- **(a) What:** build `identified_surveys` + `pending`. Park `reply_tracker` and everything only it needs (`replied`, `bounced`, `waitingFor: reply.<step>`).
- **(b) Evidence:** rule 11 says it explains survey reminders, reply follow-ups, bounce fixes and "didn't attend" follow-ups. Only the first exists in an example (`survey-w2-reminder`). No recipe uses `reply.*`, `replied` or `bounced`. The rule's own test is "explains 3 or more things"; today it explains 1.
- **(c) What breaks:** no "remind people who did not reply" and no bounce marking. The pre-flight check for `reply.*` is never exercised anyway. Rule 11 can stay as a design note.
- **(d) Saving:** 1 manifest, 2 state columns, 1 pre-flight branch (about 3 lines), the full-Gmail scope from one of its two users, first-build test 5 (message and thread ids). Option on top: merge `identified_surveys` and `pending` into one "survey follow-up" plugin; then `reads`/`writes` and the `tracker` kind have no user.

### 4. Do not create a sixth kind: `delivery`
- **(a) What:** do not write the `delivery` plugin kind (`hub_send`, `gmail_drafts`, `handoff`). The first build sends with the hub, full stop. "The engine prepares the list, then sends it" stays as two functions in the code, not a plugin idea.
- **(b) Evidence:** no recipe, instance, manifest, schema or script mentions `hub_send`, `gmail_drafts`, `handoff` or `delivery`. REVIEW problem 1: no field says which delivery is used. Contradiction: RULES.md says "`delivery` removed" under "Cuts applied", while rule 10 is built on delivery plugins. That is two meanings of one word (an earlier send-limits block, and this plugin idea).
- **(c) What breaks:** sending drafts from your own mailbox (your a mail-merge add-on habit) waits. When wanted, add it as one option on `send_email` (for example `send: drafts`), not a new kind. The approval screen already shows the prepared list.
- **(d) Saving:** 1 plugin kind never exists (6 to 5), 3 manifests never written, 1 company or step field never added, rule 10 shrinks to a build note, REVIEW problem 1 is closed, and first-build tests 4 and 6 (draft layout, draft quota) are no longer needed for sending.

### 5. Plugin manifest fields that nothing reads
- **(a) What:** remove `emits`, `listensTo`, `author`, `resumable`, and `cost` on sources and templates from `plugin.schema.json` and the manifests.
- **(b) Evidence:** `listensTo` and `author`: in the schema only, no manifest. `emits`: in 3 manifests, read by nothing (rule 11's `reads`/`writes` replaced the event idea). `resumable`: `true` in all 6 manifests that set it, and rule 8 already makes every plugin resumable, so it carries no information. `cost` on `group_address`, `sheet_list`, `hris_report` and both template plugins repeats rule 1, or is 0. `hris_report` says 1 email per recipient for a data fetch, which is wrong.
- **(c) What breaks:** nothing today. Rule 7 (budget planner) needs `cost` only on `send_email` and `calendar_block`.
- **(d) Saving:** 4 of 16 schema properties; about 14 manifest lines (6 `resumable`, 3 `emits`, 5 `cost`).

## Later (not now, in order of value)
1. **Rule 2 is not enforced.** `preflight.py` never checks `do:`, a segment `source` or `attendance.method` against a manifest. `program.json` uses `staff_lookup`, which has no manifest, and passes. The schema also hard-codes the plugin names (`source` and `method` lists), so every new plugin needs a schema edit. This is a fix, not a cut: check names against the manifests, and let a segment be `{id, label, source, with}` like a step. Today `ref`, `of`, `waitingFor` and `messages` sit on every segment but each belongs to one source.
2. **Instance mixes config and state** (REVIEW problem 2). `status` belongs in the Sheet. Its 5 values can be 3: `draft`, `live`, `paused`. "Completed" follows from the end date (rule 8); "cancelled" acts the same as paused.
3. **Fields that drive no rule:** `deadline` anchor and `registrationDeadline` (only `preflight.py` and the schema mention them), session `needsRoom` and `track` (nothing reads them), `duration` (only `calendar_block` could use it, so move it to that step's `with`), recipe `description`. About 6 properties.
4. **Rules, 12 to 9.** Fold rule 6 into rule 2 (REVIEW already says it is a principle). Rule 9 is a process, not a design rule: move to build notes. Rule 10 becomes a note if cut 4 is accepted. Rule 11 shrinks if cut 3 is accepted. REVIEW still says "11 rules": there are 12.
5. **Hold-knobs overlap:** `mode`, `ifLate`, `waitFor`, `pause`. With default `approve`, `ifLate: ask` is the same as approve. Real values in examples: `skip` twice, `ask` once (the default), `send` never. `mode: auto` appears once (`final-survey`) and the cohort instance sets it back to `approve`. Evidence only: "approve by default" is decided. If you want it smaller: `ifLate` becomes `skipIfLate` (yes/no), and `auto` is set per event, not in the recipe. Side benefit: a recipe shared by someone else cannot send by itself.
6. **Words:** the docs say segment, list, group, source, audience, pending list. Pick `list` (and `group address`) everywhere. The picture already does.
7. **Park until needed:** `hris_report` (not in any example; needs credentials and a privacy check; the HR system access unverified) and `gmail_draft` (full Gmail scope; keep only if first-build tests 3 and 4 pass; Program uses Gmail drafts today, so ask which you really need).
8. `waitlist: {enabled}` can be a plain yes/no. `stepOverrides.skip` has one use (none in the cohort file).

## What I checked and did not check
Checked: all rules, schemas, manifests, recipes, instance, templates, `preflight.py` (including self-test and the Program run), and a search of every file for each field named above.
Not checked: `DECISIONS.md` middle sections (skimmed; I trusted the latest on each topic), the three `.gs` test scripts (not read, and no Google behaviour tested), the original repo, and whether Program's real shape matches `program.json` (it says it is invented). Savings are counts of properties and lines, not hours. Cuts 1, 2 and 3 take away features, so each needs your yes.

## Am I convinced? 7 questions
Answer each out loud before you build the Sheet. If one stalls you, that is the place to simplify more.
1. Can I explain the whole system to a colleague in two minutes, using only the picture?
2. Can I name the 3 things a person sets for a new event (recipe, dates, who), and say where each lives?
3. If a step is due and I do nothing, do I know what happens (nothing is sent) and where I would see it?
4. Can I say, without looking, what one tick does and what it never does (call the HR system, wait for replies)?
5. For each plugin kind left after the cuts, can I give one real example I would use in the next 3 months?
6. Is there any field in the Program recipe or the cohort file whose purpose I cannot explain in one sentence?
7. Would I be happy if the first build had no QR check-in, no reply tracking and only "send by the hub"? If not, which one is non-negotiable, and why?

## Still UNVERIFIED: first-build tests (from REVIEW.md)
1. Forms: prefilled links for a copied form; match responses by email.
2. Web app returns the signed-in user's company email (self_scan). Gone if cut 2.
3. Google Doc export keeps images (`template-test.gs`).
4. Gmail draft keeps layout and images (`draft-test.gs`); can another admin read it?
5. Can the engine capture message and thread ids after `GmailApp.sendEmail`? Gone if cut 3.
6. Do Gmail drafts count against email quota? Gone from sending if cut 4.
7. `Utilities.parseDate` / `formatDate` with the event time zone.
8. One send to the real company-wide alias costs 1 quota (only a small group was tested).
9. Holiday calendar import. Only if wanted.
Also open from DECISIONS: copying a hub to another account and running Set up; the tick with 10 live events of 1,500 rows; `setDestination` into the hub Sheet; verified-email limited to the company domain.
