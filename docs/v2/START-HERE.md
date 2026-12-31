# Start here — Direct's Commercial app (v2)

**Read this first.** Updated **24 Dec 2026** (Riyadh). This page replaces every older start page. Where it
disagrees with any other Drive file, this page wins; where it disagrees with `DECISIONS.md`, `DECISIONS.md` wins and this page is fixed.

**Where the files are.** The repository is public: <https://github.com/abdoulmagd911/Direct-Business>, branch
`v2/main`, folder `docs/v2/`. Any file opens as plain text at
`https://raw.githubusercontent.com/abdoulmagd911/Direct-Business/refs/heads/v2/main/<path>` — for example
<https://raw.githubusercontent.com/abdoulmagd911/Direct-Business/refs/heads/v2/main/docs/v2/DECISIONS.md>. If a session
cannot open web addresses, a Claude Code session can read them and answer for it.

## What this is

- **v2** is Direct's internal Commercial app, rebuilt from scratch in the `v2/` folder of this repository: My day,
  Tasks, Projects, Partners and Suppliers, Pipeline, Finance, Achievements with their KPIs, the Appraisal, the Overview
  and the numbered reports. Only Direct staff use it.
- **The old app** — everything else in this repository (`index.html`, `js/`, the root `CLAUDE.md`, `docs/DECISIONS.md`
  with its D- and M-numbers) — is retired. Its rules do not apply to v2, except the shell rules and guards in the root
  `CLAUDE.md`, which every session follows.
- **Live**: www.directksab2b.com, built from `v2/main`. Hosting and database are both named `direct-commercial`.

## Where things stand

_Brought up to date on 31 Dec 2026. The record of each change is its landing note in `docs/v2/landings/`; the rules are
in `DECISIONS.md`._

- **Production** is `v2/main` on https://www.directksab2b.com (also https://direct-commercial.vercel.app), with the
  database of project `kimadjvaxgiqzjaukuqg`. Pull request 446 (with 444 and 445 inside it) was merged on 30 Dec and is
  live with its database since 31 Dec, 01:24; pull request 448 since 31 Dec, 13:03. Pull request 449 was merged on
  31 Dec, 16:32.
- **After it:** the change after 449. This page reaches `v2/main` with it, and doesn't list what it brings.
- **Merged is not the same as checked.** The landings merged since 23 Dec (62c to 100) and what 449 fixed still need a signed-in check on the
  live site; the evidence so far is the automatic checks and local rounds.

### On production

- **The daily work:** My day (notes, ideas, reminders, the week), Tasks (list, board, calendar), Partners
  and Suppliers, Discount codes, Finance (the invoice import, what counts, the checks), Achievements and KPI pace
  (Reports), the Activity log, Files, and Settings (organization and access, targets, finance, work).
- **The appraisal** (Landings 60 to 62d, V664 to V668): only a plan in force counts; the evidence page for the cycle; one
  scoring formula; the screens for self, manager review, calibration, acknowledge and lock, with the HR file; cycles,
  templates, grade bands and points tables set by clicks. The real 2025 template waits for the owner's word.
- **Department KPIs by clicks** (Landing 62e): a plan for any year, with a target for each quarter and for the year.
- **The fix plan of 2 Dec** (Landings 63 to 69 and 71 to 73): Finance entry and reading, records that showed the wrong
  thing, who may write, partner records and codes, My day and Tasks, Activity and Undo, wrong numbers and dates, sign-in
  hardening, phone and right-to-left.
- **The Vision board** (Landing 74, V672) and **the Career view** (Landing 75, V673): both read only. The Career view is
  for the person, their direct manager and an admin.
- **The Pipeline** (Landing 76, V700 to V705): boards kept by clicks (Corporate deals, Tenders, Partnerships and any an
  admin adds), their stages, funnel, card fields, tasks and files; a member sees the cards they are on.
- **Projects** (Landing 77, V706 to V709): the list and each project's page (progress, tasks, partner and Pipeline card,
  people, files, updates, activity); statuses, list columns and page sections kept by clicks.
- **The Overview** (Landing 78, V710 to V714): everyone sees their own; the team's side is an access setting; each person
  arranges it.
- **Numbered reports** (Landing 79, V715 to V719): monthly and quarterly, a draft until issued, then frozen under its
  number, with CSV and PowerPoint.
- **Themes** (Landing 80, V674 and V675): light, dark and Direct, with an accent and a preview.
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

### Live since 31 Dec (pull request 446)

- **A closed month locks the imported invoices too** (Landing 87, V540): what the close kept is what every screen shows;
  later news is listed under the month. An invoice cancelled after it was paid stops counting (V541), and one invoice sits
  under one organisation (V542). See `landings/LANDING-87.md`.
- **One document counts once, whichever door it came through** (Landing 91, V544 to V546): typed, imported, included again
  or undone; the self-check names a number that counts twice. The import keeps each row's people, product and lines (V547),
  and reads one file of the whole company (V548). See `landings/LANDING-91.md`.
- **A sale, its own invoice row and its billing invoice count once** (Landing 93, V549): anything that needs to know what counts
  reads `finance.counted_unit`. Unpaid invoices are owed (V597); a name only suggests an organisation (V598). See
  `landings/LANDING-93-FINANCE.md`.
- **Draft reports go with a leaver, and boards read once** (Landing 86, V366 to V368): a draft report is handed over to
  somebody who writes reports; a board stays fast as its cards grow; the 1,000th card of a year has its number.
- **KPIs with typed monthly results** (Landing 62f, V570 to V574): a KPI such as revenue or satisfaction has its result typed
  each month, with a unit, a direction and an as-of day; it reads the same on KPI pace, the Overview and the reports.
- **Backups and the go-live reset** (Landing 88, V560 to V566): a sealed copy of everything every night outside the app,
  proven by a restore; the reset with its preview, its refusals and the steps of the day in `GO-LIVE-RUNBOOK.md` §4.
  Both wait for the owner: the backup for its storage keys, the reset for his word.
- **Organisations loaded from a file** (Landing 90, V580 to V584): Partners and Suppliers › Load from a file reads Excel
  or CSV, matches its columns, shows what each row would do, loads and undoes it; see `landings/LANDING-90.md`.
- **Achievements, KPIs and invoices linked** (Landing 92, V591 to V594): an achievement counts for the KPIs or says why not,
  has an impact level and names its invoices; Finance and KPI pace read the link; see `landings/LANDING-92.md`.
- **A client's own credit limit** (V589, V590): seen with Finance and set on its record; see
  `landings/ROW-48-CREDIT-LIMIT.md`.
- **An HR number for each person, and an appraisal item tied to an achievement category** (Landing 93, V750 to V754).
- **An issued report is corrected by its next version**, and says what changed since (Landing 94, V770 to V777).
- **Ask in a record's Discussion** (V760 to V762, carrying out V624): a decision, feedback or help, with a day and an answer; a bulk
  assign says at the start which tasks keep their Responsible.
- **Past achievements pasted on Achievements** (Landing 95, V780), **one live discount code per organisation per service**
  (Landing 96, V781 and V782) and **views and a full export on every list** (Landing 97, V800 to V802).
- **Activity opens fast on a long log** (V790), and a leaver's KPIs are handed over too (V595).

### Live since 31 Dec (pull request 448)

- **The menu holds nine entries at most** (Landing 98, V803) and **an on/off switch for every module** (Landing 99, V847).
- **One rule for a discount code's sales, and a typed total must match its lines** (Landing 100, V820 and V821).
- **Finance before the real files:** an expense is the same one whichever file it is read from (V833), a typed number that
  can be read two ways is refused (V841), and "Proforma Date" is read as the creation date (V851).
- **A figure is read by who may open its page** (V843 to V845); see `landings/FIGURES-FOLLOW-THEIR-PAGE.md`.
- **Smaller:** a removed note reads as not there (V825), one Arabic word for each term (V826), one action on a phone on
  four more pages (V816), example data for three pages (V815).

### In pull request 449 (merged on 31 Dec)

What a signed-in walk through 448 on a copy found, fixed.

- **Finance says one number for one sale:** a hand-typed Fully Paid invoice counts as received (V857), a closed month keeps
  its services and adds no warning (V855), and a change after the close is said where people look (V856).
- **An admin resets a forgotten password** on the person's page (V877).
- **Four settings that changed nothing are off the pages** (V876): the export formats, the figures in an organisation's
  header, the stand-in for a missing logo, and the days after which an invoice is due.
- **The bell, Activity and History name their records in plain words** (V858, V871, V872).
- **A leaver's work goes only to somebody who can open it** (V886), and a helper can open the task (V875).
- **Smaller:** a KPI leads to its achievements (V861), an invoice's number on an achievement opens it in the Ledger (V862),
  a refused Undo says why, and a long title no longer stops a whole paste (V866).

### Not built, and the order from here

- **The order of work (the owner, 23 Dec 2026):** finish what is open before anything new, with no new scope unless the
  owner asks. What is open, who holds it and when it finishes stands in one place only, the owner's tracker sheet (not in
  this repository).
- **Still to come:** the real figures and people.
- **Arabic for everyone** stays off (V517) until the owner has approved the words; every screen has its Arabic.
- **Later modules** are in `FUTURE-MODULES.md`.

### How changes reach the live site

- **Data in production is test data** until the go-live wipe, which runs only on the owner's word (V533,
  `GO-LIVE-RUNBOOK.md`). Changes made to live data outside a landing — the test logins, plan activations, data
  corrections — are recorded in `BUILD-STATE.md`.
- **Each landing** is one branch and a pull request into `v2/main`, reviewed by somebody who did not build it, the full
  checks green, then used on the live site as the TEST users at desktop and phone width. When several wait, they are
  joined in one pull request, because one full round of checks takes about 100 minutes (V659).
- **Earlier, kept for the record:** day one was set for Sunday 18 Oct 2026 (V655, owner 23 Oct), with staff access and
  the test-data reset as separate steps; go-live had been postponed before that (V609).

## The ten rules that matter most

1. **No real data in this repository.** No real company, client or person data and no secrets, ever — it is public.
   Real data lives in the Drive knowledge base.
2. **Nobody pushes to `v2/main`.** A PR merges only when QA posts "cleared at `<sha>`" on a head that contains the
   latest `v2/main` and CI is green; the architect merges it (V600, V532). A docs-only PR skips the re-level (V604).
3. **One lane per session**, with its own branches and V-numbers (V519; "Who does what" below).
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

The five builder lanes of October (V519) ended with their work. Since 23 Dec each open piece of work has its own session:

- **Branches** start with `v2/a-` to `v2/e-` for a change, `v2/q-` for testing and `v2/architecture` for decisions.
- **Decision numbers** are given out in small blocks when the work starts. The next free ones are V750 to V999 (V575). The
  check A18 refuses a number above V999 and a number used twice.
- **Nobody reviews their own work**, and nobody merges without the owner's yes.

## How to continue

1. Read this page; then, for your subject, search `DECISIONS.md` for its words or V-numbers and read the plan's row
   for your step.
2. Open GitHub: the pull requests into `v2/main` and their latest comments show the queue and who holds what.
3. A new rule is the next V-number of your block, recorded in the same PR as the change.
4. Anything that needs the owner goes to the oversight, in plain words.

## Decisions

`DECISIONS.md` holds every one with its date and its reason, the newest wording first where one replaced another. Each
landing note names the decisions it made. V-numbers never change.
