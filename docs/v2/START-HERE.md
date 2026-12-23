# Start here — Direct's Commercial app (v2)

**Read this first.** Updated **8 Oct 2026, 00:45 Riyadh** (7 Oct, 21:45 UTC). This page replaces every older start page and
is written whole each time — nothing below is a patch on older text. Where it disagrees with any other Drive file, this
page wins; where it disagrees with `DECISIONS.md`, `DECISIONS.md` wins and this page is fixed.

**Where the files are.** The repository is public: <https://github.com/abdoulmagd911/Direct-Business>, branch
`v2/main`, folder `docs/v2/`. Any file opens as plain text at
`https://raw.githubusercontent.com/abdoulmagd911/Direct-Business/refs/heads/v2/main/<path>` — for example
<https://raw.githubusercontent.com/abdoulmagd911/Direct-Business/refs/heads/v2/main/docs/v2/DECISIONS.md>. If a session
cannot open web addresses, a Claude Code session can read them and answer for it.

## What this is

- **v2** is Direct's internal Commercial app, rebuilt from scratch in the `v2/` folder of this repository: clients and
  suppliers & partners, My day, Tasks, Past work and achievements now; KPIs, Pipeline, Finance, Reports and Appraisal
  later. Only Direct staff use it.
- **The old app** — everything else in this repository (`index.html`, `js/`, the root `CLAUDE.md`, `docs/DECISIONS.md`
  with its D- and M-numbers) — is retired. Its rules do not apply to v2, except the shell rules and guards in the root
  `CLAUDE.md`, which every session follows.
- **Live**: www.directksab2b.com, built from `v2/main`. Hosting and database are both named `direct-commercial`.

## Where things stand

_Brought up to date on 22 Dec 2026 (it had read 8 Oct). The record of each change is its landing note in
`docs/v2/landings/`; the rules are in `DECISIONS.md`._

- **Production** is `v2/main` on https://www.directksab2b.com (also https://direct-commercial.vercel.app), with the
  database of project `kimadjvaxgiqzjaukuqg` at 322 migrations. The last landing merged is **62b** (15 Dec).
- **Built and on production:** My day (notes, ideas, reminders, the week), Tasks (list, board, calendar), Partners
  and Suppliers, Discount codes, Finance (the invoice import, what counts, the checks), Achievements and KPI pace
  (Reports), the Activity log, Files, and Settings (organization and access, targets, finance, work).
- **The appraisal, so far:** a plan is draft, in force or closed and only a plan in force counts (Landing 60, V664);
  a task shows the idea it came from (Landing 61, V665); the Appraisal page shows a person's dated, evidenced
  achievements for the 1 April – 31 March cycle to the person, their direct manager and an admin (Landing 62,
  V666); the appraisal's tables, its one scoring formula, its six steps and the HR export are in the database with no
  screen yet (Landing 62b, V667).
- **The Pipeline** (Landing 76, V700 to V705): boards kept by clicks (Corporate deals, Tenders, Partnerships and any an
  admin adds), their stages, funnel, card fields, tasks and files; a member sees the cards they are on.
- **Projects** (Landing 77, V706 to V709): the list and each project's page (progress, tasks, partner and Pipeline card,
  people, files, updates, activity); statuses, list columns and page sections kept by clicks.
- **Every number is the rows you see** (Landing 81, V720 to V724): what each number on Tasks, Achievements, Clients,
  Suppliers, Finance and the bell counts is one table in `landings/LANDING-81.md`.
- **Live polish** (Landing 82, V731 to V734): an achievement figure says whose it is; a closed sub-page names itself and
  leads back; one header for the Appraisal tabs; a record's History opens its lines and names records, as Activity does.
- **Fixed numbers as settings** (Landing 83, V735 to V739): the weekend, the weekly review day and the sign-in lock are
  changed in Settings; the list of other fixed numbers is in `landings/LANDING-83.md`.
- **Nineteen more settings** (Landing 84, V740 to V749): the numbers of My day, the appraisal year's month, the first
  year, the repeat rule, the age bands, the kinds of commission, and what an activity type and an outcome count as; the
  table is in `landings/LANDING-84.md`.
- **What the stress test found** (Landing 85, V361 to V365): a year before follows the calendar; Provisional leaves with a
  report's files; a leaver's Pipeline cards are handed over; what is in use stays, an Undo included; one number, one card.
- **A closed month locks the imported invoices too** (Landing 87, V540): what the close kept is what every screen shows;
  later news is listed under the month. An invoice cancelled after it was paid stops counting (V541), and one invoice sits
  under one organisation (V542). See `landings/LANDING-87.md`.
- **One document counts once, whichever door it came through** (Landing 91, V544 to V546): typed, imported, included again
  or undone; the self-check names a number that counts twice. The import keeps each row's people, product and lines (V547),
  and reads one file of the whole company (V548). See `landings/LANDING-91.md`.
- **A sale, its own invoice row and its billing invoice count once** (Landing 93, V549): anything that needs to know what counts
  reads `finance.counted_unit`. Unpaid invoices are owed (V597); a name only suggests an organisation (V598). See
  `landings/LANDING-93.md`.
- **Draft reports go with a leaver, and boards read once** (Landing 86, V366 to V368): a draft report is handed over to
  somebody who writes reports; a board stays fast as its cards grow; the 1,000th card of a year has its number.
- **KPIs with typed monthly results** (Landing 62f, V570 to V574): a KPI such as revenue or satisfaction has its result typed
  each month, with a unit, a direction and an as-of day; it reads the same on KPI pace, the Overview and the reports.
- **Backups and the go-live reset** (Landing 88, V560 to V566): a sealed copy of everything every night outside the app,
  proven by a restore; the reset with its preview, its refusals and the steps of the day in `GO-LIVE-RUNBOOK.md` §4.
  Both wait for the owner: the backup for its storage keys, the reset for his word.
- **Organisations loaded from a file** (Landing 90, V580 to V584): Partners and Suppliers › Load from a file reads Excel
  or CSV, matches its columns, shows what each row would do, loads and undoes it; see `landings/LANDING-90.md`.
- **The order of work from here (the owner, 22 Dec 2026), one landing at a time:** 62c the appraisal screens ·
  62d the template, section weights as a setting (70/20/10 until confirmed), a made-up TEST template and one whole
  cycle run by the TEST users — the real 2025 template waits for the owner's word · department KPIs editable on
  screen, the 2026 plan filled and in force with a Responsible on each KPI, a 2027 plan in draft · the stress-test fix
  plan of 2 Dec (Landings 63–73; it is written in `egm-fix/FIX-PLAN-2026-12-02.md` on the notes branch
  `claude/nice-einstein-v6ntng`, draft PR #417) · the Vision board, then the Career view · Pipeline with its funnel,
  Projects, Overview, numbered monthly and quarterly reports · Arabic from the 271-term list · the test-cleanup list
  and the hard-reset preparation (no wipe).
- **Not built yet:** Overview, the appraisal's screens, numbered reports, and Arabic switched on
  for everyone (V517).
- **Data in production is test data** until the go-live wipe, which runs only on the owner's word (V533,
  `GO-LIVE-RUNBOOK.md`). Changes made to live data outside a landing — the test logins, plan activations, data
  corrections — are recorded in `BUILD-STATE.md`.
- **Each landing** is one branch, one push, a pull request into `v2/main`, the full checks green, then used on the
  live site as the TEST users at desktop and phone width.
- **Earlier, kept for the record:** day one was set for Sunday 18 Oct 2026 (V655, owner 23 Oct), with staff access and
  the test-data reset as separate steps; go-live had been postponed before that (V609).

## The ten rules that matter most

1. **No real data in this repository.** No real company, client or person data and no secrets, ever — it is public.
   Real data lives in the Drive knowledge base.
2. **Nobody pushes to `v2/main`.** A PR merges only when QA posts "cleared at `<sha>`" on a head that contains the
   latest `v2/main` and CI is green; the architect merges it (V600, V532). A docs-only PR skips the re-level (V604).
3. **One lane per session**, with its own branches and V-number range (V519; the table below).
4. **A screen change names its gate card** or is not merged (V508); a module opens only after its three-job phone test
   (V509) and sits behind its switch until then (V513).
5. **Nothing is deleted.** Records are archived and restorable; every change is logged and can be undone (V97, V128).
6. **Words, lists, stages and thresholds live in Settings**, not in code; new data gets real tables with row-level
   security and the change log (V97, V513).
7. **Sessions never touch the hosted databases.** The production job on `v2/main` applies each merge's migrations
   (V181); the repository's guards refuse the rest, and a refusal is never routed around.
8. **The owner does not wait.** Finished, tested work goes ahead on the recommendation; the oversight signs gate cards
   under his standing instruction; he keeps only passwords, the go-live word and his own account settings (V532).
9. **A feature earns its place**: it replaces manual work, goes live only once tested, and is reviewed after about four
   weeks — keep, move to Details, or archive (V607).
10. **To the owner: plain words, one clear next step, Riyadh time.** No tool call ever prompts him; anything needing his
    word goes to the oversight.

## Where the truth lives

| Subject                                                                                        | The one place (paths under the repository above)                |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Every rule, with its reason (newest wins; overruled text is struck and names what replaced it) | `docs/v2/DECISIONS.md`                                          |
| How the app is built                                                                           | `docs/v2/TECH-SPEC.md`                                          |
| What is built next, by whom, tested how                                                        | `docs/v2/BUILD-PLAN.md`                                         |
| The go-live steps                                                                              | `docs/v2/GO-LIVE-RUNBOOK.md`                                    |
| Screen briefs and their gate cards                                                             | `docs/v2/briefs/`                                               |
| Questions still open for the owner                                                             | `docs/v2/OPEN-QUESTIONS.md`                                     |
| Real names, figures, the team list, call findings                                              | the Drive knowledge base — never this repository                |
| The owner's original blueprint (history, not rules)                                            | `docs/v2/BLUEPRINT.md`                                          |
| The Drive's other numbered files (06, 08, 11, 20 …)                                            | background; each carries a banner, and this page wins over them |

## Who does what

| Session            | Lane                                                       | Branches          | V-numbers                         |
| ------------------ | ---------------------------------------------------------- | ----------------- | --------------------------------- |
| Oversight (Cowork) | Relays the owner, signs gate cards (V532), keeps the Drive | —                 | V400–V599                         |
| Architect          | Decisions, spec, plan; runs the merge train                | `v2/architecture` | V600–V699 (V650–V699 from 20 Oct) |
| Builder A          | Database, server, CI                                       | `v2/a-…`          | V100–V199, V700–V749              |
| Builder B          | Screens, the shell, the organisation pages                 | `v2/b-…`          | V200–V269                         |
| Builder C          | Arabic, exports, the Past work grid                        | `v2/c-…`          | V300–V369                         |
| Builder D          | The Tasks screens                                          | `v2/d-…`          | V270–V299                         |
| Builder E          | The achievements screens                                   | `v2/e-…`          | V370–V399                         |
| QA 1, QA 2         | Review and clear PRs; never change app code                | `v2/q-…`          | —                                 |

## How to continue

1. Read this page; then, for your subject, search `DECISIONS.md` for its words or V-numbers and read the plan's row
   for your step.
2. Open GitHub: the pull requests into `v2/main` and their latest comments show the queue and who holds what.
3. A new rule is the next V-number in your range, recorded in the same PR as the change.
4. Anything that needs the owner goes to the oversight, in plain words.

## Decisions since V519 (the newest are V609–V625)

V520 A contact's sides sort it, never hide it · V521 An MoU sets the side chosen on the achievement · V522 A banned
word for the consumer segment · V523 The Partnerships and improvements reports are monthly · V524 A note on a record
says who can see it · V525 Undo on money is parked with Finance's redesign (deferred) · V526 The Vision board joins the
later modules · V527 The Vision board is a read-only view over what is already recorded · V528 Ideas on My day · V529
The weekly nudge: the week's closed tasks become achievements in one tap · V530 Later: an e-mail forwarded into a note ·
V531 Every task and achievement carries an automatic number · V532 The owner does not wait · V533 Test data may be
entered in production until the wipe · V534 Linked records, one file library and one comments feature (Stage L) · V600
The merge train · V601 An MoU still sets Prospect, as a system act · V602 While production could not be rebuilt, a
merged migration only added (ended with the build of 3 Oct) · V603 A tender moved to Signed logs its Contract signed
achievement · V604 A docs-only PR merges without a re-level · V605 Task and Log achievement in the +; day one opens
Tasks, Past work and achievements · V606 The organisation is the home of its work · V607 A feature earns its place ·
V608 A docs-only merge does not make a code PR stale; the architect brings a cleared PR level on GitHub · V609
Go-live postponed, day one set by the owner · V610 A sale belongs to its created month and counts once fully paid ·
V611 Every paid transaction counts; cost 0 and Provisional until expenses are approved · V612 Commissions only through
Payments invoice lines · V613 A channel tag; individuals credited only when Commercial · V614 A tender at its signed
value, consumed by its transactions · V615 SAR as recorded; VAT never stored or shown · V616 A monthly tax invoice is a
link, except what it adds · V617 No wallet balance shown as money; two numbers, never one · V618 The Payments export
import is built first · V619 A tender's signed value is sales credit, revenue comes from its bookings · V620 A closed
month never changes · V621 Products with no supplier cost are a setting, Final at cost 0 · V622 The 2026 money is
imported, every row editable in the app, after a hand-entry round · V623 The fee on a monthly invoice is revenue · V624
Ask: a request for a decision, feedback or help, after go-live · V625 Personal credit: finished work counts for the
person, apart from the department's KPIs.

## Coming next

This page becomes the entry to about ten subject files, each rule stated once in its current form; `DECISIONS.md`
becomes the dated history; the builders' build records move to a build log. V-numbers never change.
