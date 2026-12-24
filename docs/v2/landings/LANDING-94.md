# Landing 94 — An issued report can be corrected

24 Dec 2026 · branch `v2/c-landing-94-corrected-reports`, from `v2/c-decision-numbers` (037fcf8c) · tracker row 96 · no
pull request of its own. Decisions V770 to V777; V778 and V779 were not used.

## What a person gets

1. **Correct report** on an issued report, for whoever writes reports: a reason, then a draft of the next version. Typed
   lines and figures come along; the app's own figures are read again.
2. **Version 2** takes the place of the first once issued: RPT-2026-014-V2. The first stays readable and is marked
   "Replaced", with a link each way.
3. **What changed**: on an issued report, what its pages say today against what it says; on a correction, what it changed
   from the version before.
4. **The files** carry the version, the reason and the list.
5. **Without Finance** the list holds none of Finance's money, and "Provisional" no longer stands beside a hidden figure.

## Choices made without waiting for an answer

- The number stays and the version is added to it, so a report already sent out is recognised.
- The pipeline is not read again for a correction (V772).
- Who starts the correction is its Responsible, and it is due the day it is started. Both can be changed on the draft.
- The reason cannot be edited: remove the draft and start again.

## Database

`20261225140000_report_an_issued_report_is_corrected.sql`: three columns on `report.report` (`edition`, `corrects_id`,
`reason`), no new table and no setting, so neither the reset list nor the registry changes. No row changes.

**Going back:** take "Write and issue reports" away in Access; what was issued stays readable.

**Follow-up** (after the review of 1e798491): `20261225170000_report_what_a_correction_and_its_history_say.sql`, functions
only. What the history of a report returns (V775), KPIs in riyals in the list of changes (V776), and the day of a kept
pipeline (V777).

## For whoever joins this branch

- **`report.add` is declared by both this branch and `v2/c-small-faults-before-go-live`** (V596), and this one runs later.
  When the two are joined, put that branch's body into this migration and keep this one's single change: the last report
  is found by `order by r.period_start desc, r.edition desc`. RPT-05 is red if the first is lost, RPT-06 if the second is.
- That branch lets drafts follow a change of the appraisal year's month (`report.drafts_follow_the_year`). A draft
  **correction** should keep the period of the report it corrects: add `and r.edition = 1` there when the two are joined.
- `Report`, `ReportRow` and `ReportHead` have new required fields; a test that writes one out needs them.
- Regenerate `supabase/grants.expected` after the join.

## What was checked

- Database: 481 of 481 from zero; after the last edit to the migration (the way `report.add` is declared) the six
  report tests again. New: RPT-06 and RPT-07. 12 new deliberate breaks and 31 nearby ones, each caught.
- Unit: 2,565 of 2,565, with a new file; 5 deliberate breaks, each caught. Lint, types and the repository's checks green.
- Browser, on a production build: the new spec on PC and phone, its Arabic half, and the specs of reports, the Overview,
  KPI pace, the gallery and taps: 32 passed, 1 skipped (it skips itself).
- The follow-up: the seven report tests (RPT-08 is new) and the 25 others that read a history, 8 new deliberate breaks in
  the database, 1 in the files and 1 in the browser, each caught; the specs of corrected reports, reports and Activity.
- Not run here: the full browser suite; the pull request's checks run it.
