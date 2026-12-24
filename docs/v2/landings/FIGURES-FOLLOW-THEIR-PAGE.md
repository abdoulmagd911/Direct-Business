# A figure is read by who may open its page

Branch `v2/c-figures-follow-their-page`, from `v2/c-next-joined-after-445` (700a63cd). Decisions V843, V844 and V845;
V846 is free. Two migrations: `20261225205930` (one column, functions) and `20261225205945` (the registry sync).

| Where                                        | Before                                                              | Now                                                    |
| -------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| Discount codes                               | the page's level alone showed a code's revenue, cost and profit     | they need View on Finance too (V843)                   |
| Activity, history, Recently deleted, notices | the person who typed an entry of Finance always saw it              | they need View on Finance (V844)                       |
| Activity                                     | a figure typed into a report was told to every reader of the report | it needs KPIs, as the report's own section does (V845) |

## How

- `finance.codes_as_read` takes the three figures out after they are counted; `api.codes_list`, `api.codes_detail` and
  `api.codes_by_company` go through it. `finance.codes_list`, `codes_detail` and `codes_by_company` are **not** redefined
  here: `v2/c-code-count-and-typed-total` does that, and either branch can be joined first.
- `core.entity.owners_need_page`, from the registry's `ownersNeedPage`, is read by `authz.can_see_as` and its many-rows
  twin `authz.can_see_among` (V790). A person without the page is asked less than before, so Activity is no slower.
- `report.sees_figure` asks the level of the page the Plan indicators section belongs to.

Activity on a local copy with 47,000 made-up actions, reading 500: a head 0.06 s before and 0.09 s now; a person without
Finance whose whole log is entries of Finance, so that the log is walked to its end, 0.45 s.

## When joining

- The registry sync must be the newest one: make it again after joining a branch that has its own (V726).
- `v2/c-module-switches` (`20261225204000`) also redefines `authz.can_see_as` and `authz.can_see_among`. Git shows no
  conflict, but the file here runs later and would drop its `core.table_off` lines. Joined, a file after both holds
  each function with both rules: its `core.table_off` test at the top, and `owners_need_page` before the owners.
- `CodesScreen.tsx` is also changed by `v2/c-code-count-and-typed-total`: keep both. `CodeLedgerRow` there may have no use.
- One new line in `grants.expected`.

## Tests

- `CODE-07`, `HIST-07`, `RPT-10`: each reads the same thing as a person who may and as one who may not; ten deliberate breaks
  in `supabase/tests/sabotage/`. HIST-07 and RPT-10 end with `test.same_sight`.
- `tests/unit/codes/a-codes-money-has-a-place-with-finance-only.test.tsx`, three breaks in
  `tests/sabotage/figures-follow-their-page.mjs`.

## Not here

- A recorded use of a code and a code's partner are the Discount codes page's records, and their author still sees them
  without that page (V143). They hold an invoice's number and its discount, no revenue, cost or profit.
