# Landing 62 — The appraisal, first version: a person's evidence for the cycle

15 Dec 2026 · base `eb69b3de` (Landing 59) · target `v2/main` · branch `v2/c-landing-62-appraisal-evidence` · by pull
request.

Approved by the owner: his yes to Landing 62 of 15 Dec, and his words on a call the same day: appraisal and personal KPIs
run to the end of March each year, 2026 uses the same version as 2025, and the department KPIs stay as they are to the end
of 2026. It follows V666 (new, this landing), V625 (personal credit), V68 (what counts), V96 (who sees it) and P6-4's
"self-registration — my achievements in this cycle".

## What the review found

`/appraisal` was a placeholder ("Being built"): no table, no read, nothing connecting a person's achievements to an
appraisal, and no screen could make a category personal, so there was nothing to group them by.

## What changes

1. **The Appraisal page shows a person's evidence for a cycle.** The cycle is **1 April to 31 March**, labelled by its two
   years ("2026-27"); the page offers this year's and the two before. It lists the person's own achievements dated in
   the cycle, grouped by appraisal section (the personal sections first, then the department's work) and by category.
   An achievement with **no date or no evidence is listed and marked "Not counted"**, with the reason (V68); the totals
   above show what counts, what has no date, what has no evidence, and the deal value of what counts.
2. **The department's KPIs of the cycle sit beside it**: for each department category with a target in a plan in force or
   closed (never a draft — Landing 60), the cycle's target, the department's actual, and the person's own counted share.
3. **Who sees it is V96's three people**: the person, their direct manager and an admin. A colleague, another manager, a
   head or a viewer is refused under the page's name. A manager and an admin get a choice of person (a manager: themselves
   and their direct reports; an admin: anyone).
4. **An admin can make a category personal** from the plan screen (Settings → Performance → the plan → a category): a
   switch "Counts for the person's appraisal only" and its appraisal section. A personal category never counts for a
   department KPI (Landing 60) and shows under its section here.

**Writes nothing.** The page only reads. **Not built here, and not decided:** the appraisal's scales, templates,
scores, steps (Self → Manager → Shared → Locked) and grades, and where they live. The 3 Dec handover (a link to HR, no
grades in the workspace) and V515 (the appraisal stays here, one export to HR when locked) disagree, and the owner is
being asked; the loading of the 2025 version (the twelve personal KPIs, 70/25/5, the grade bands) waits for its source.

## Decisions taken

- **The cycle is 1 April to 31 March** (owner, on a call). V506 and V68 are corrected to say so (V506 read "through April
  2026").
- **Credit is the owner's** (V625): only achievements the person owns appear; a participant is not credited here.
- **A personal category that names no section** (it cannot exist in the database, which refuses it) would sit with the
  department's work; the page never invents a section name.
- **A row links to its achievement only when the reader may open it**; a manager who may read the evidence but not the
  record sees the title as text.

## Database

Migration `20261215120000_perf_appraisal_evidence.sql` — forward-only: `perf.appraisal_cycle_start`,
`perf.appraisal_evidence` and `api.appraisal_evidence` (reads only). No row changes; no money touched (a deal value is a
typed figure, V505). The grants snapshot gains three functions for signed-in people only.

## Tests

- Database `APR-01` (cycle bounds including the last day of March, what counts, the department's KPIs with a draft left
  out, and the three people who may read it).
- Unit `landing-62-the-appraisal-shows-a-persons-evidence-for-a-cycle.test.tsx` (11 tests, English and Arabic).
- Browser `landing-62-appraisal-evidence.spec.ts` (a member's own page; their manager reads it; a colleague is refused;
  375 px; an admin makes a category personal and its achievement shows under its section).
- Sabotages: `tests/sabotage/landing-62.mjs` (7, unit), `landing-62-e2e.mjs` (2) and four database ones
  (`an-appraisal-is-open-to-a-colleague`, `a-cycle-starts-in-march`, `an-appraisal-counts-an-achievement-with-no-evidence`,
  `an-appraisal-kpi-counts-a-draft-plan`), each proved red.

## Files

`v2/supabase/migrations/20261215120000_perf_appraisal_evidence.sql`, `v2/supabase/grants.expected`,
`v2/src/modules/appraisal/{types.ts,screens/AppraisalEvidence.tsx}`, `v2/src/app/(app)/appraisal/page.tsx`,
`v2/src/modules/perf/screens/PlanDetailScreen.tsx`, `v2/src/modules/perf/types.ts`, `v2/src/core/db/database.types.ts`,
`v2/messages/en.json`, `ar.json`, the tests and sabotages above, `docs/v2/DECISIONS.md` (V666, V506, V68) and this note.

## Verification

Local, 15 Dec 2026: types, lint, format, checks, generated types, registry all clean; unit 2,015 passed; database 400/400; sabotage 917 proved red, 0 failures; end-to-end 590 passed, 3 failed — the same `screens-p3-7` axe colour-contrast flake (conflict dialog, bell panel) that also fails on clean main in alternating runs; no test loosened. CI: see the PR.
