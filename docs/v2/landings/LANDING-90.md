# Landing 90 — Organisations loaded from a file

23 Dec 2026 · branch `v2/c-landing-90-load-from-file`, from `v2/c-landing-86-reports-and-fast-boards` · decisions V580
to V584 · audit line D4.

| Before                                                       | Now                                                                   |
| ------------------------------------------------------------ | --------------------------------------------------------------------- |
| Organisations, contacts and client IDs were typed one by one | They are loaded from an Excel or CSV file, up to 5,000 rows at a time |
| A repeat was found only when somebody typed the same name    | The preview finds repeats inside the file and against the app         |

Partners and Suppliers › **Load from a file**: choose the file, check which column is which, Preview, answer the rows
under "To decide", Load. The result has one Undo for the whole load.

Menus: none added. Buttons: one, on the Partners and Suppliers lists of who may add organisations and set identifiers
(not on a phone, where the page still works at its address). One new page for each list.

## Good to know

- One migration, no registry sync: `20261225090000`. It adds functions only. **No new table**, so
  `scripts/ops/reset-scope.json` (Landing 88) needs no line for it; what a load writes lies in the partner tables, which a
  reset wipes already.
- The real corporate clients export was loaded once on a private copy (24 Dec, tracker row 118) and every count agreed.
  It showed two faults, both fixed: its "Registration Numbers" cell holds several labelled numbers, and the VAT number
  was saved as the CR; and one organisation with hundreds of contacts was cut off by the database
  (`20261225120000`, ORGFILE-03).
- Before the first real load: take the test rows out of the export, and give its customer types a place. Its words
  (Small Company, Travel Partner …) are not in the app's type list, so all of those rows take the one type chosen.
- Not loaded on purpose: credit limit, credit days, billing cycle, tender amounts, ID type and ID number.
- An old `.xls` is refused in words: save it as `.xlsx`.

## How it is proven

Database: ORGFILE-01, ORGFILE-02 (5 deliberate breaks). Without a browser: 4 test files (8 breaks). In a browser:
`landing-90-load-from-a-file` and `landing-90-arabic.alone` (3 breaks), wide and at phone width, English and Arabic.
By hand, with made-up files on one machine: 2,981 rows (2,725 organisations, 2,975 contacts) previewed in 3 seconds and
loaded in 40; the connection cut twice during a load of 1,155, then continued and undone in 8 seconds with nothing left.
