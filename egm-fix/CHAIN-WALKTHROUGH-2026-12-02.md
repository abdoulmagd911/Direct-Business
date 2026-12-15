# The chain, end to end: idea → task → achievement → department KPIs → appraisal

Read-only analysis, 2 Dec 2026. Live database (project `kimadjvaxgiqzjaukuqg`, plain SELECTs only) and the code on
`v2/main` (head eb69b3de). No code changed, nothing fixed, no function created, no sign-in setting touched. Counts only;
no names or amounts.

## One-line answer

The chain is **built for three hops and missing the last two.** An idea can become a task, and a done task can become an
achievement. After that the chain stops: a department KPI plan can never be switched on, nobody is Responsible for any
KPI, and the appraisal is a blank page with no tables behind it.

## The five hops

| Hop | Link in the database | Who presses it | Status |
|---|---|---|---|
| 1. Idea → Task | `my.note_link` (note → entity table + id). `entity_id` has no foreign key to the task. Written by `api.note_turn_into` | The note's author: "Turn into" on the note | Built; one-way (the task never shows its idea) |
| 2. Task → Achievement | `perf.achievement.source_task_id` → `work.task(id)`, a real foreign key. Written by `perf.achievement_log` | Full on KPIs, or Own on KPIs if you own, created or help on the task: "Log achievement" on a done task | Built; "Routine or Achievement?" question (V625) not built |
| 3. Achievement → Department KPI | `plan_id` + `category_id` on the achievement; a KPI is one row of `perf.target` (plan, category, month) | Targets: admin only (Full on settings.performance) | Built but **no plan can be activated**; pace ignores plan status |
| 4. KPI → Responsible person | `perf.kpi_responsible` (plan, category, person) | Nobody: no screen calls it | **Missing** |
| 5. Achievement / KPI → Appraisal | none | none | **Missing** — no table, no link, nothing reads it |

## What the live database holds at each hop (2 Dec)

**Hop 1.** 8 live ideas. 1 has been turned into a task (that task is done). 12 notes of any kind have been turned into
tasks in total.

**Hop 2.** 48 done tasks; 20 of them have an achievement (28 have none). The 1 task that came from an idea is done and has
**no achievement**, so the full chain has never been walked once on live. 57 live achievements, 20 of them from tasks.
(The count read 59 earlier today and 57 now: Rocky's TEST records are being added and removed during the round.)

**Hop 3.** Commercial's 2026 plan has 34 monthly targets across 4 categories. 42 achievements sit under that plan; 32 are
in one of those 4 categories (the other 10 are in categories with no target, so no KPI can ever show them). The plan's
status is `draft`. All 5 plans on live are draft.

**Hop 4.** 0 rows in `perf.kpi_responsible`.

**Hop 5.** 0 appraisal tables in the database. 0 of 35 achievement categories have `appraisal_section_code` set. 0
categories are `personal` scope (all are department scope). `/appraisal` is registered with levels Admin full; Head,
Manager and Member own; Viewer none, so the page is reachable and empty.

## Where the chain breaks, with evidence (C1–C9; the plan's B-numbers are Batch 1b findings)

**C1 — A plan can never be switched on.** `perf.plan.status` defaults to `draft`
(migration 20261002040000_perf_achievements.sql:29). There is no `update perf.plan` anywhere in the migrations, so no
function can activate or close a plan. Nothing reads the status: `perf.plan_of` does not check it
(20261002040000:212-215), and `perf.kpi_pace` joins plans on `deleted_at` only (20261126100000_perf_kpi_pace.sql:203). A
draft plan therefore counts exactly like an approved one. Live: 5 of 5 plans are draft.

**C2 — Nobody is Responsible for any KPI.** `perf.kpi_responsible` is empty. Landing 54's own note says "No screen calls
it yet" (docs/v2/landings/LANDING-54.md:52-54). Every KPI on the pace page reads "Responsible: Not set"
(KpiPace.tsx:196-199).

**C3 — Only the admin can set targets.** On `settings.performance` only the admin role has a level; Head and Manager have
none. The head of Commercial cannot set his own department's KPIs. (Also noted: Commercial has no head recorded at all on
live; the test department does.)

**C4 — Personal categories can feed department KPI pace.** `perf.kpi_pace` does not filter on `category.scope`, and
`target_guard` does not refuse a personal category (20261109000040:46-62). No personal category exists live today, so
nothing is wrong yet; the first one made would be wrong.

**C5 — The appraisal is a placeholder.** `/appraisal` renders a header and the words "Being built — use Tasks or
Achievements for now." It reads no data (en.json:910). `modules/appraisal/module.ts` only registers the route and its
access levels. There is no appraisal schema in any migration. Recorded as paused by V632 (BUILD-PLAN.md:659;
DECISIONS.md:1172 "The appraisal cycle is not built yet"; docs/BACKLOG.md:26).

**C6 — Nothing reads `appraisal_section_code`.** The column exists, with the rule that a personal category has a section
(20261007085930_perf_personal_credit.sql:8-19), and is only written by the category save and copied when a plan opens. No
match in `src/`. The migration itself says "P6-3 reads it" and "no category-to-KPI mapping exists yet" (:1-6). Live: 0 of 35
categories carry one.

**C7 — CORRECTED 15 Dec. "Routine or Achievement?" is built, as a strip, for part of the tasks.** The first version of this
note said the question was "agreed, not built". That was wrong: it is built as the Done strip ("This task is done — log it
as an achievement?" with **Log achievement** and **Not an achievement**), shown for a task that is done, closed after 7 Nov,
linked to a partner or marked High priority, and with no achievement yet (`tasks/rules.ts:576-602`), and as the Thursday
review list for done tasks that were not logged (routine tasks hidden by default). What is true: the strip is **not
asked** for tasks that are neither partner-linked nor High (by design: no task→KPI link existed when it was drawn), and
**it is mostly unanswered**. Live, 15 Dec: 49 done tasks, 12 with an achievement, 37 without — 18 closed before the 7 Nov
cut-over (never asked), 6 not eligible, 1 dismissed, and **12 eligible tasks whose strip nobody has answered**. The gap is
people answering, not a missing question.

**C8 — The idea-to-task link is one-way.** Only `my.note_link` holds it, read by `my.turned_into` (the chips on the note).
The task record shows nothing about its idea, so the chain cannot be followed from the task back.

**C9 — Achievements under an untargeted category count toward no KPI.** 10 of 42 achievements under the 2026 plan fall in
categories with no target. That may be correct (not every achievement is a KPI) but nothing on screen says so.

## What the chain needs to be one chain

1. A plan has a lifecycle: draft → active → closed, by a screen, with the status honoured by pace, by logging
   (`achievement.no_plan` should mean no ACTIVE plan) and by the page. (Landing 60.)
2. A KPI has a Responsible person, set on a screen, by whoever the owner says may set it (head of the department?).
   (Landing 60; open question on B3.)
3. The achievement shows its task (built), and the task shows its idea (missing). (Landing 61, reduced: see C7, corrected.)
4. Each category maps to an appraisal section, and the appraisal groups a person's achievements by section for a period,
   with the department KPI beside it. (Landing 62; owner must lift V632 first.)

## Dependencies

- Landing 62 needs Landing 60 first (the appraisal should read active plans) and the owner's word on V632.
- Landing 61 needs the owner's yes: it touches the auto-logging question held back on 27 Nov.
- Landing 60 alone is safe: it only touches KPI plans, which are already approved.

## Not examined

The signed-in screens (Rocky's round). The Arabic wording of the chain's screens. Reports → KPI pace page as a signed-in
role.
