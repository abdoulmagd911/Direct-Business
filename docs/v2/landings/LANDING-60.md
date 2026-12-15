# Landing 60 — KPI plans work

15 Dec 2026 · base `eb69b3de` (Landing 59) · target `v2/main` · branch `v2/c-landing-60-kpi-plans` · by pull request.

Approved by the owner: his yes to Landing 60 of 15 Dec ("yes to Landing 60 (KPI plans) … Go ahead with all three under
your usual rules"), after the review of 2 Dec found the chain from achievements to the department KPIs broken at three
places. It follows V664 (new, this landing), V632's stages and P5-5 ("Plan editor"), V449 (the pace bands) and V405 (one
Responsible, at most three KPIs each).

## What the review found

- All 5 plans on live were `draft` for ever: no function changed a plan's status, and nothing read it, so a draft counted
  in KPI pace exactly like a plan in force.
- Nobody was Responsible for any KPI (0 rows), and no screen could set one: every KPI read "Responsible: Not set".
- A personal category (a person's own credit) could carry a department target and would have counted toward the
  department's pace.

## What changes

1. **A plan has a status you can change.** On a plan's screen (Settings → Performance → the plan) the status shows as a
   word — Draft, Active, Closed — with one line saying what it means for KPI pace, and the one button that moves it on:
   **Activate plan** (draft), **Close plan** (active), **Reopen plan** (closed). Each asks first, naming the plan, and the
   screen shows the new state at once. Only an admin sees it, like every Settings page.
2. **KPI pace counts the plans in force.** A draft plan's targets are left out; the page says how many it left out ("Not
   counted yet, in a draft plan: 2"), and in an empty month it says why, with the way to activate for an admin. A closed
   plan still counts, so a past month shows what it was.
3. **Each KPI has a Responsible, set on the plan screen.** Under the targets, a list of the plan's KPIs (the categories
   that have a target), each with a person to choose or "Not set". The database's rule stands: one person for each KPI,
   at most three KPIs for one person in a year — a fourth is refused in words.
4. **A personal category cannot carry a department target**, and is never a KPI in pace.

**Not changed:** logging an achievement (it goes to the year's plan whatever its status), who may set targets (admin
only), and every figure on every page. **No data was changed on live.**

## Decisions taken

- **Draft is not counted; closed is.** The first is what "draft" has to mean; the second keeps a past month readable.
- **Logging is untouched.** Making logging need an active plan would have stopped all logging on live, where every plan
  is still a draft, and would have blocked past work on closed years.
- **Allowed moves** are draft → active, active → closed, closed → active. An active plan does not go back to draft.
- **Who sets the Responsible:** the admin, from the plan screen. The database door (`api.kpi_responsible_set`) already
  lets anyone with Full on KPIs in the department do it; no screen offers it to them. Whether the head of a department
  should set targets and the Responsible is still a question for the owner and is **not** settled here.
- **The Arabic words are drafts** for the Arabization pass: مسودة / سارية / مغلقة for the status; تفعيل الخطة, إغلاق
  الخطة, إعادة فتح الخطة for the buttons; المسؤول عن كل مؤشر for the Responsible list.

## What the owner needs to do after it is live

**Activate the Commercial 2026 plan** (Settings → Performance → the plan → Activate plan). Until then KPI pace shows
nothing counted and says so: that is the new rule working, not a fault. The 2024 and 2025 plans can stay as drafts.

## Database

Migration `20261215100000_perf_plan_lifecycle.sql` — forward-only: `perf.plan_set_status` and `api.plan_set_status`,
`perf.plan_responsibles` and `api.plan_responsibles` (the plan screen's read), `perf.target_guard` (a personal category is
refused), and `perf.kpi_pace` again, with the status filter and `draft_hidden`. No existing row changes; no money touched.
The grants snapshot gains the four new functions, for signed-in people only (`supabase/grants.expected`).

## Tests

- Database `PCE-04` (status moves, who may, stale version, pace with draft / active / closed, a personal category);
  `PCE-02` and `PCE-03` now put the plan in force first (their precondition changed: they were testing pace on a plan
  that used to count while draft — no assertion was changed).
- Unit `landing-60-a-plan-has-a-status-and-each-kpi-a-responsible.test.tsx` (9 tests, English and Arabic).
- Browser `landing-60-plan-lifecycle.spec.ts` (draft is left out and says so → activate → counted → Responsible set →
  closed → reopened, and nothing scrolls sideways at 375 px). The Landing 54 browser spec's seed now puts its plans in
  force; the local demo seed does too.
- Sabotages: `tests/sabotage/landing-60.mjs` (7, unit), `landing-60-e2e.mjs` (2) and four database ones
  (`a-draft-plan-counts-in-pace`, `a-manager-changes-a-plan-status`, `a-draft-goes-straight-to-closed`,
  `a-personal-category-carries-a-target`).

## Files

`v2/supabase/migrations/20261215100000_perf_plan_lifecycle.sql`, `v2/supabase/grants.expected`,
`v2/src/modules/perf/screens/PlanDetailScreen.tsx`, `KpiPace.tsx`, `types.ts`, `pace.ts`,
`v2/src/app/(app)/settings/performance/[id]/page.tsx`, `v2/src/core/db/database.types.ts`, `v2/messages/en.json`,
`ar.json`, the tests and sabotages above, `v2/scripts/fixtures/seed-local.mjs`, `docs/v2/DECISIONS.md` (V664) and this note.

## Verification

- Full local checks, from `eb69b3de`: types, lint, format, structure checks (19 green), generated types and registry
  clean; unit 2,013/2,013; database 400/400; browser 630 passed, 0 failed.
- Sabotages: the whole unit, check and lint battery plus the new ones — 917 sabotages, 0 failures; the four new database
  sabotages and the browser sabotages were each proved red by hand (the browser ones with the stack's own settings).
- CI: the pull request's run, 13 jobs.
