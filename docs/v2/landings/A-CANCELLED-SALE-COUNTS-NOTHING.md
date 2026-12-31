# A cancelled sale counts nothing, though its monthly invoice is paid

31 Dec 2026 · branch `v2/c-a-cancelled-sale-counts-nothing`, from `v2/main` (fd10f5af) with
`v2/c-finance-undo-and-late-payment` (71835514) · decision V896 · database file `20261225232000`.

A made-up monthly invoice of 200, paid, for a sale of 120 and one of 80 that was cancelled:

|         | Before                      | Now                                                      |
| ------- | --------------------------- | -------------------------------------------------------- |
| Revenue | 200, two sales              | 120, one sale                                            |
| Checks  | nothing                     | the 80: "Invoice of more than its listed sales"          |
| Closed  | paid late, cancelled or not | only the sale that is not cancelled is said as paid late |

Menus: none added. Buttons: none added. No screen changed.

## Good to know

- Only sales recorded here change. Imported sales and closed months read as before.
- When the cancelled sale was also imported and is paid in the file, the imported one counts and Checks lists it once, as V811 says.
- One view (`finance.money_row_live`, one condition more) and one function (`finance.held_rows`, which now works out the
  money rows once instead of three times). No table, right or setting changes.
