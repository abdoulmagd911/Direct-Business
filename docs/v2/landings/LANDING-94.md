# Landing 94 — An issued report can be corrected

24 Dec 2026 · branch `v2/c-landing-94-corrected-reports`, from `v2/c-decision-numbers` (037fcf8c) · tracker row 96 · no
pull request of its own. Decisions V770 to V774; V775 to V779 were not used.

## What a person gets

1. **Correct report** on an issued report, for whoever writes reports: a reason, then a draft of the next version. Typed
   lines and figures come along; the app's own figures are read again.
2. **Version 2** takes the place of the first once issued: RPT-2026-014-V2. The first stays readable and is marked
   "Replaced", with a link each way.
3. **What changed**: on an issued report, what its pages say today against what it says; on a correction, what it changed
   from the version before.
4. **The files** carry the version, the reason and the list.
5. **Without Finance** the list holds no money, and "Provisional" no longer stands beside a hidden figure.

## Choices made without waiting for an answer

- The number stays and the version is added to it, so a report already sent out is recognised.
- The pipeline is not read again for a correction (V772).
- Who starts the correction is its Responsible, and it is due the day it is started. Both can be changed on the draft.
- The reason cannot be edited: remove the draft and start again.

## Database

`20261225140000_report_an_issued_report_is_corrected.sql`: three columns on `report.report` (`edition`, `corrects_id`,
`reason`), no new table and no setting, so neither the reset list nor the registry changes. No row changes.

**Going back:** take "Write and issue reports" away in Access; what was issued stays readable.

## For whoever joins this branch

- `report.add` is changed **in place** (one `order by`), so it keeps what `v2/c-small-faults-before-go-live` does to it
  (V596), as long as this migration comes after. It stops with an error if it no longer finds the line.
- That branch lets drafts follow a change of the appraisal year's month (`report.drafts_follow_the_year`). A draft
  **correction** should keep the period of the report it corrects: add `and r.edition = 1` there when the two are joined.
- `Report`, `ReportRow` and `ReportHead` have new required fields; a test that writes one out needs them.
- Regenerate `supabase/grants.expected` after the join.

CHECKS
