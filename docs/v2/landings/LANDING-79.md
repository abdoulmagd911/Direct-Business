# Landing 79 — The numbered reports

23 Dec 2026 · base Landing 78 (`v2/n-overview-reports`, still open as a pull request) · target `v2/main` · branch
`v2/n-landing-79-reports` · by pull request. Lane O of the brief of 23 Dec 2026. Boards 46 to 52.

New decisions: V715 (draft and issued), V716 (the number), V717 (the Overview), V718 (who reads and writes), V719 (the
set-up and the files). It follows V1, V3, V11, V40, V103, V670, V710 to V714.

## What a person gets

1. **Reports → Issued reports**: the year's reports with number, period, status, issuer and files; any year from 2024 to
   next year; filters and saved views. **Monthly summary** and **KPI pace** are the other two tabs, unchanged.
2. **New report**: a kind and a period. The last period that is over is offered first.
3. **The report**: Results (with the change on a year before), KPI pace, Pipeline, Achievements, Challenges and Next
   month; a quarter adds Plan indicators and opens with its long sections folded. Challenges, targets and notes are typed
   with a Responsible and a day; what the app counts is never typed.
4. **Issue report**: the next number, and the report is closed for good.
5. **Files**: PDF, PowerPoint, CSV, in English or in Arabic.
6. **The Overview**: a Reports block, and "Report to issue" in Waits on me.

## What an admin can change without code

| What                                                                                  | Where                               |
| ------------------------------------------------------------------------------------- | ----------------------------------- |
| Kinds of report: add, name, length, year followed, due day, offered or not, remove    | Reports → Edit sections             |
| Sections of a kind: add, name, order, hide, remove                                    | the same                            |
| Lines of Plan indicators: a KPI, a Finance figure or one typed by hand, percent, name | the same                            |
| Number: prefix, format, digits, next number, starts again each year or never          | the same                            |
| Files and languages of a kind                                                         | the same                            |
| Who writes reports, who opens them                                                    | Settings → People & access → Access |
| Where the Reports block stands on the Overview                                        | Overview → Arrange                  |

## Choices made without waiting for an answer

- **The set-up is a window, not a side drawer** as the board draws it: it is the app's own component for a form.
- **A name typed in the set-up is the name in the language on screen**; the other language keeps its own.
- **How the next number is typed sets its digits**: 015 is three.
- **A report is typed in the language of the screen**; the sheet in the other language is for reading and exporting.
- **The PDF is the browser's print**: one press opens the print window, where "Save as PDF" is chosen.

## Not in this landing

A correction of an issued report · a list of what changed since the issue · older reports made outside the app ·
comparing two reports · search inside reports · a review step before the issue · a revenue target in Results. None is
needed to issue a report; each is a decision of its own.

## Database

`20261224130000_report_numbered_reports.sql`: a schema `report` with seven tables, its read and write doors, and the
Overview's read. `20261224130100_core_registry_sync.sql` is generated. No existing row changes and no money is touched:
every figure is read.

**Going back:** set Reports to None in Access, or put the monthly summary back at `/reports`; the tables harm nothing.
A report already issued should be kept.

## Shared files touched (small edits, listed for the merge)

`supabase/registry.json` · `supabase/grants.expected` · `src/core/db/database.types.ts` · `messages/en.json` and
`messages/ar.json` (`pages.numberedReports`, `cap.reports`, `errors.report`, `activity.labels.report`, words under
`pages.overview`) · `docs/v2/DECISIONS.md` (its end) · `src/ui/globals.css` (the print rules, at its end) ·
`src/modules/perf/screens/ReportSummary.tsx` and `KpiPace.tsx` (the tab row). Regenerate the first three after a merge
rather than settling them by hand.

## Tests changed on purpose

| Test                                 | Why                                                               |
| ------------------------------------ | ----------------------------------------------------------------- |
| OVW-01, landing-78-overview          | The Team view starts with a sixth block, Reports                  |
| access, employee-view                | `/reports` is headed by its first view, "Issued reports"          |
| landing-54-kpi-pace and its sabotage | The way to KPI pace is the tab, not a button                      |
| gallery, taps                        | `/reports/summary` is walked too, so the moved page stays covered |

## What was checked

- Database: 412 of 412 tests from zero, with three new ones (RPT-01 to RPT-03); 12 sabotages, each caught.
- Unit: 2,132 of 2,132, with 13 new ones; 4 sabotages, each caught.
- Browser, on a production build: the new spec on desktop and at 375 px (4), its Arabic half (1), and the specs this
  landing touches: 47 of 47, and 2 of 2 in Arabic. 3 new browser sabotages and the changed one of Landing 54, each caught.
- The PowerPoint file was opened by two other programs, and the printed page was looked at as a PDF, in Arabic.
- **Found by the browser test and fixed**: saving the set-up failed for a real person, because the API's connection
  refuses an update that names no rows; the database tests, on a direct connection, could not see it.
- Not run here: the full browser suite; the pull request's checks run it.
