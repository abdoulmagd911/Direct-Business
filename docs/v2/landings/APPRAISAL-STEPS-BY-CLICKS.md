# Tracker row 182: the steps of an appraisal by clicks

Branch `v2/c-appraisal-steps-by-clicks`, on pull request 449's head 0892cdc1. Decisions V891 and V892 (V893 not used).

- Where: Appraisal, Set-up, Cycles, the button "Steps" on a cycle. Each step has Edit (both names and a day) and, for
  Draft and Acknowledged, Hide or Show. Buttons added: one on each cycle; the rest open under it.
- Database: `20261225231200` (table `appraisal.cycle_step`, a row only for a step somebody changed; the starting words are
  `appraisal.step_start()`) `20261225231300` (Career and Vision say the step's name) and the registry sync `20261225231600`. The door is `api.appraisal_cycle_step_save`.
- It writes again, whole: `appraisal.cycle_open`, `start`, `acknowledge`, `lock`, `get`, `home`, `setup`,
  `overview.waits`, `perf.career_view`, `perf.vision_board`, `audit.record_history` and `audit.activity`. A later change starts from these texts.
- The reset empties the new table with the cycles.
- The screens still work while the site is newer than its database: without steps in the answer they show today's six.

## Tests

- `supabase/tests/perf/APR-08-…sql`, with six deliberate breaks.
- `tests/unit/appraisal/the-steps-of-an-appraisal-read-as-the-admin-set-them.test.tsx`, with four, and one each in the Career and Vision tests.
- `tests/e2e/the-steps-of-an-appraisal-by-clicks.alone.spec.ts`, with two.
