# The three faults of the walk of KPIs, achievements and appraisal

31 Dec 2026 · branch `v2/c-walk-group-4-links`, from 2e32bfbd · tracker rows 40, 79 and 153 · V861 and V862 (V863 to V865
are not used) · one database file, 20261225220000 (one function, no table, no change to the registry or the grants).

## What changes on screen

- **KPI pace**: the actual of a counted KPI is a link to the achievements behind it. The achievements list then says
  "Counted in the KPIs" among its filters, and Clear filters takes it off.
- **An achievement's invoices**: each number is a link to the invoice in the Ledger, on its own day.
- **An Undo that is refused** says why. Until now an admin who pressed Undo in a toast and was refused always read "The
  server did not answer. Try again.", whatever the reason: the reader looked for the reason beside `error`, and the
  route puts it inside. Undo from Activity and Restore from Recently deleted lost only the detail ("still in use: 1").

## The simplicity gate (V633)

1. Adds: two links on figures and numbers already there. No button, no menu entry, no screen.
2. An existing pattern serves: the list's filters in the address; the top search's way to an invoice.
3. Each link is a 44 px tap on a phone.

## Tests

ACH-21; `tests/unit/perf/walk-group-4-links.test.tsx`; the browser test of Landing 92 now goes from the KPI to the
achievement and on to the invoice. Eight sabotages: `tests/sabotage/walk-group-4-links.mjs` (6) and two under
`supabase/tests/sabotage/` (the-achievements-behind-a-kpi-...).

## Left out

An achievement's page does not lead back to its KPI: it names its category, and a category is not always a KPI.
