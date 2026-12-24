# Landing 97 — Every list has views, filters, sorting and a full export

24 Dec 2026 · branch `v2/c-landing-97-views-and-export`, from `v2/c-next-joined-after-445` (04171eeb, then joined with its 9b116718) · tracker row 110 ·
no pull request of its own. Decisions V800 to V802; V803 to V809 were not used. **No migration, no setting, no new
table**: neither the registry nor the reset list changes.

## Page by page

| Page                                 | Saved views | Filters | Sorting           | Export                                                  |
| ------------------------------------ | ----------- | ------- | ----------------- | ------------------------------------------------------- |
| Tasks, Partners, Suppliers, Projects | had         | had     | had               | **new**                                                 |
| Pipeline                             | had         | had     | the board's order | **new**                                                 |
| Achievements                         | **new**     | had     | had               | **new**                                                 |
| Discount codes                       | **new**     | had     | **new**: 4 orders | **new**                                                 |
| All files                            | **new**     | had     | had               | **new**                                                 |
| Activity (Changes)                   | **new**     | had     | newest first      | **new**                                                 |
| Reports                              | had         | had     | had               | **new** for the list; each report's own files stay      |
| Finance ledger                       | had         | had     | —                 | had; now safe from formulas, and Arabic opens as Arabic |
| Monthly summary, Appraisal           | —           | month   | —                 | had                                                     |

My day, Overview, KPI pace, Career, Vision, sign-ins, the settings log and Recently deleted are not lists of records:
they get no export (V801). The Finance ledger's file still holds the counted rows only, by its own rule (Landing 32),
and has no sorting: Finance is being changed on another branch.

## Buttons

One more on each list, Export, the same for every role that opens the page, plus Save view on the four pages that had
none. No menu entry. On Discount codes the four state pills became the page's views, so the bar replaced them.

## Found on the way and fixed

- Activity offered Undo on a request already undone (V802).
- The Finance ledger's file let a name that starts with "=" run as a formula, and opened Arabic as broken letters.

## For whoever joins this branch

- `SavedViewsBar` takes children; `activity/page.tsx` and the older pages of the log go through `loggedRows`.
- `src/modules/finance/ledger.ts` and `FinanceReport.tsx` changed by a few lines each: keep both sides.
- Two older deliberate breaks (landing-31 codes, landing-69) were pointed at the moved lines.

## What was checked

- Unit: the whole suite, with a new file (13 tests: a list of 1,001 rows is read whole). Lint, types, format, checks green.
- By hand, in a browser on a production build: 10 pages, admin and member, 1440 and 375 px, English and Arabic; both
  choices pressed and every file read. 1,068 tasks and 2,547 changes came whole, tasks in about 3 seconds.
- Browser tests: the new spec, and the specs of every page touched. 12 new deliberate breaks, each caught.
- Not run here: the full browser suite and the database suite (nothing in the database changed).
