# Evently Current-State Spec (v1)

Single source of truth for the data-driven `recipes/` redesign. Supersedes conflicting older entries in [DECISIONS.md](DECISIONS.md) (which remains as the chronological log).

---

## 1. Core Rules (Active)

1. **Lists get one message each; groups get one shared message.**
   Applies to `send_email`, `calendar_block` (list = individual guests, group = single guest), personalization (bare `{{Column Header}}` allowed for lists only), quota cost (list = N, group = 1), `to: all` (= every list, never groups or `pending`), and surveys.
2. **A recipe names things; a registry resolves them.**
   `do:` (actions), `source:` (lists), and template sources all resolve against plugin manifests in `plugins/`. If it is not in the recipe, it does not happen. `registration` is built in. `preflight.py` enforces this.
3. **Time is an anchor plus an offset (`anchor±N[mhdw]`).**
   Supported anchors: `start`, `end`, `session:<id>`. Times are wall-clock in the event time zone (`instance.timezone`, defaulting to `company.json` `timezone`). Non-working days (weekends + `Holidays` tab / `company.json` holidays) shift before-anchor steps earlier, after-anchor steps later, and keep `±0` on the anchor.
4. **Recipes say what and when; instances fill in who, where, and which day.**
   Most specific value wins (`company.json` → recipe → instance). On go-live, the engine freezes a copy of the recipe so later recipe edits do not mutate a running event.
5. **Nothing is sent unseen.**
   Events start in `draft` (preview only). Step `mode` is `approve` (default) or `auto`. Overdue steps (past `company.json` `graceHours`) follow `ifLate`: `ask` (default), `send`, or `skip`. Every event has a pause switch.
6. **Every action plugin declares its quota cost.**
   `send_email` and `calendar_block` declare `cost` so the planner can sum daily email (1,500 cap; 2,000 same-domain) and calendar usage before running.
7. **The Sheet is the truth; the engine keeps no memory.**
   One hub = one Google Sheet with a container-bound script. No hub config lives in Script/Document Properties (only admin-managed credentials like HR report secrets).
8. **Pre-flight validates everything before go-live.**
   `preflight.py` checks schema, plugin manifests, segment/session/role references, templates, stray braces, group/personal rules, and `reads`/`writes` dependencies.
9. **Engine prepares, then sends (build note, not a plugin kind).**
   v1 sends directly via Apps Script. Draft/handoff delivery can be added later as an option on `send_email`.
10. **Plugins connect through shared state in the Sheet.**
    In v1 this covers the survey follow-up chain only: `identified_surveys` writes `responded`; `pending` reads `responded` to build a follow-up list.
11. **Registration status is computed from rows.**
    Status (`registered`, `waitlisted`, `cancelled`) is a pure function of Inbox rows + capacity: first N valid rows by timestamp are `registered`, the rest `waitlisted` in order, duplicates by email keep first row, cancels are rows. Promotion is recomputation. A `registration` list has 3 fixed messages (`registered`, `waitlisted`, `promoted`), reviewed once at go-live and then sent automatically.

---

## 2. Active Plugin Kinds (4)

| Kind | Active Manifests (`plugins/`) | Purpose |
|---|---|---|
| `action` | `send-email`, `calendar-block` | Performs a scheduled step |
| `source` | `sheet-list`, `group-address`, `hris-report`, `pending` (+ built-in `registration`) | Supplies recipients or derived lists |
| `template` | `template-google-doc`, `template-gmail-draft` | Returns `{subject, html}` (+ inline images) |
| `tracker` | `identified-surveys` | Writes state column (`responded`) used by `pending` |

Parked for Build 2 (`parked/`, not installed): `self-scan` (QR/attendance check-in) and `reply-tracker` (`replied`/`bounced` columns).

---

## 3. Placeholders & Templates

- **Person/list fields:** `{{Column Header}}` (must not contain `.`; matches the sheet column header). Forbidden on `group_address` steps.
- **System fields (dotted):** `{{event.name}}`, `{{event.start}}`, `{{event.end}}`, `{{session.<id>.date|time|location}}`, `{{role.<role>}}`, `{{survey.<id>}}`.
- **Surveys:** Each event gets its own copy of the master Google Form at go-live. Default is anonymous (shared link); `identified: true` requires `identified_surveys`.

---

## 4. Google Sheet Layout (Config vs. State Split)

One hub = one Google Sheet. Runtime state stays in Sheet tabs—**never** inside recipe/instance JSON.

### Global Tabs

| Tab | Purpose | Columns |
|---|---|---|
| `Config` | Recipes, event config, and plugin enable/settings JSON (writes guarded by `LockService`) | `id \| kind (recipe\|event\|plugin) \| json \| updatedAt \| updatedBy` |
| `Events` | Runtime event state (split out from instance JSON) | `eventId \| recipeId \| status (draft\|live\|paused) \| frozenRecipeJson \| formId \| responseSheetTab \| wentLiveAt \| pausedAt \| pausedBy` |
| `Templates` | Template registry | `id \| source (google_doc\|gmail_draft) \| ref` |
| `Holidays` | Admin-maintained non-working days | `date (YYYY-MM-DD) \| name` |
| `Steps` | Per-event scheduled step execution state | `eventId \| stepId \| dueAt \| status (pending\|awaiting_approval\|sending\|sent\|skipped\|failed) \| approvedBy \| approvedAt \| sentCount \| lastError \| updatedAt` |
| `Audit` | Append-only engine & human action log | `timestamp \| eventId \| actor \| action \| target \| details \| result` |

### Per-Event Tabs (created at go-live, archived when done)

| Tab Pattern | Purpose | Columns |
|---|---|---|
| `Inbox:<eventId>` | Raw form responses (`FormApp.setDestination`); read-only to engine | Form timestamp + verified email + form fields (plus cancel rows) |
| `Reg:<eventId>` | Source of truth for computed registration & tracker state | `email \| firstName \| ...templateCols \| registeredAt \| cancelledAt \| computedStatus (registered\|waitlisted\|cancelled) \| msgRegisteredSentAt \| msgWaitlistedSentAt \| msgPromotedSentAt \| responded` |

> [!NOTE]
> `instance.schema.json` currently still carries `status` for `preflight.py` display; once the GAS engine is built, treat `Events.status` as authoritative and keep `draft`/`live`/`paused` only (completed = past `end`, cancelled = paused).

### Roles & Permissions

| Role | Capabilities |
|---|---|
| **Admin** | Edit script/plugins, manage `Script Properties` secrets, maintain `Holidays` & `Config`, run `Evently > Set up` (creates the single tick trigger) |
| **Organiser** | Create/edit events in `draft`, preview schedule, approve/skip steps, pause/resume own events, trigger HRIS snapshot refresh |
| **Viewer** | Read-only access to `Events`, `Steps`, `Reg:*`, `Audit` |

---

## 5. Tick Engine Invariants

- **Exactly one installable trigger** (`tick`), created by `Evently > Set up` (runs every 15 minutes). No `onFormSubmit` trigger.
- **Time budget:** Stop cleanly by elapsed time (~4.5 min against the 6 min Apps Script limit) with per-row sent state so the next tick resumes without double sends.
- **Library-ready boundary:** Keep the Apps Script shell thin (menu, trigger, UI glue); engine functions accept `Spreadsheet` as an argument.
- **HRIS snapshot rule:** The tick never calls external HR APIs; snapshots happen at go-live or on manual/daily request.

---

## 6. Unverified Apps Script Spikes (Run Live in Workspace)

Cannot be executed from the local shell; run these in `script.google.com` on a Workspace account before writing the full engine:

- [ ] [template-test.gs](template-test.gs) — Google Doc HTML export preserves formatting, links, and inline images; zero stray braces.
- [ ] [draft-test.gs](draft-test.gs) — Gmail draft preserves layout/inline images; confirm whether another admin's mailbox can access it.
- [ ] [speed-test.gs](speed-test.gs) — Confirm real company-wide group alias costs 1 email quota (only small group tested so far).
- [ ] `FormApp.setDestination` into an existing hub Sheet tab; confirm `makeCopy` preserves settings and whether verified email can be restricted to the company domain.
- [ ] Prefilled links on a copied Google Form + matching responses by email (`identified_surveys`).
- [ ] `Utilities.parseDate` / `Utilities.formatDate` wall-clock behavior in the event time zone.
- [ ] Copy hub Sheet to a second account and run `Evently > Set up` (triggers do not copy).
- [ ] Tick runtime benchmark with 10 live events × 1,500 rows (scale check).

---

## 7. Reconciliation With Existing `src/`

| Existing Path | Status | Recommendation |
|---|---|---|
| `src/core/compliance-policy.ts`, `compliance/requirements.json`, `scripts/check-compliance.ts` | Reusable | **Keep** — applies to both designs (retention, erasure, allow-list) |
| `src/core/rbac-guard.ts` | Reusable | **Adapt** — simplify to `admin` / `organiser` / `viewer` roles above |
| `src/gas/sheet-repo.ts`, `src/gas/gateway.ts`, `scripts/bundle-gas.js` | Reusable | **Adapt** — refactor to accept `Spreadsheet` argument and match the Sheet layout in §4 |
| `src/core/event-registry.ts`, `src/types/index.ts` | Superseded | **Replace** with JSON recipe/instance loader + plugin manifest registry |
| `src/core/waitlist-engine.ts` | Superseded | **Replace** with pure row-computation function (rule 11) |
| `src/core/qr-security.ts`, `src/gas/qr-security-gas.ts` | Parked (Build 2) | **Archive/park** until attendance check-in (`self_scan` / `signed_qr`) enters Build 2 |
| `tests/gas-plumbing.test.ts`, `tests/phase1.test.ts` | Mixed | **Keep** compliance/plumbing tests; replace registry/waitlist/QR tests as the new engine lands |
