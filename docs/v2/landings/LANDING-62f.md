# Landing 62f — KPIs with typed monthly results

23 Dec 2026 · branch `v2/c-landing-62f-typed-kpis`, from `v2/c-landing-86-reports-and-fast-boards` · decisions V570 to
V574.

A KPI's result could only be a count of achievements or their deal value. One measured another way, such as revenue or
satisfaction, now has its result typed each month.

| Before                                     | Now                                                                                    |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| Every KPI counted achievements             | An admin says counted or typed, the unit, which way is better, and how a quarter reads |
| No place for a figure the app cannot count | "Type the result" on the KPI's card: the figure, the day it was true, Final, a note    |
| More was always better                     | Lower can be better, and a target can be 0                                             |
| A month with nothing logged read as 0      | Still so for a counted KPI; a typed month with no result is "Not measured"             |

It reads the same on KPI pace, the Overview, the Vision board, reports with their files, and the appraisal's evidence.
The Overview and a report say which months are missing and what is Provisional; the Overview's Finance block is marked
Provisional while a cost is not known. A month's target stays while a result sits under it.

Menus: none added. Buttons: one on a typed KPI's card (Type the result, or Correct the result), only for the people who may;
none on any other card. One choice more in the KPI form, and three that show only for a typed KPI.

## Good to know

- It stands on Landings 86, 87 and 91; the registry sync was made again there, so the record type that 91 adds stays on.
- One migration and its registry sync: `20261224230000`, `20261224230100`. It replaces whole: `perf.category_guard`,
  `perf.achievement_guard`, `perf.categories`, `perf.target_save`, `perf.target_period_set`, `perf.kpi_remove`,
  `perf.plan_add`, `perf.plan_open_inner`, `perf.plan_kpis`, `perf.targets`, `perf.kpi_pace`, `overview.kpi_quarter`,
  `overview.my_kpis`, `report.kpi_rows`, `report.indicators` and `perf.appraisal_evidence`, each from its newest version:
  Landing 84's settings (the earlier years offered, the appraisal year) stand in all three it changed.
- A second migration, `20261225100000`, replaces `report.indicators` once more: a report's Revenue, Cost and Profit
  indicators say Provisional while a cost is not known.
- One new table, `perf.kpi_reading`. The go-live reset must wipe it (V574).
- When a person leaves, who is Responsible for a KPI is not handed over. That was so before, for every KPI.
- Left out on purpose: V574.

## How it is proven

Database: PCE-06, with 13 deliberate breaks, and RPT-03 with one. Without a browser: the targets, the result form, the figures, the card, a report
and its files, and the Overview's marks (16 cases, 10 deliberate breaks). In a browser: set up, typed, corrected, undone, final and removed in English, and read in
Arabic, at 1440 px and at 375 px (2 deliberate breaks).
