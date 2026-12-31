# Landing 100 — One rule for a code's sales, and a typed total that must match its lines

24 Dec 2026 · base `v2/c-next-joined-after-445` (`700a63cd`) · target `v2/main` · branch
`v2/c-code-count-and-typed-total` · tracker rows 49 and 71 · decisions V820, V821. Both are built on the recommended answer;
neither is the owner's own words.

## Row 49 — which sales count for a discount code

Before, the Discount codes pages counted only the uses recorded by hand or by a list of uses, and Finance's sales by code and
the partner's Finance tab counted only invoices that carry the code. Now a sale counts when either is true, once, on
every screen.

### Which figures move, and why (made-up rows, code TESTSUMMER, held 1 to 31 July)

| Row       | Amount | What it is                                                    | Codes pages before | Sales by code, partner tab before | All five now                           |
| --------- | ------ | ------------------------------------------------------------- | ------------------ | --------------------------------- | -------------------------------------- |
| A         | 1,000  | carries the code, no use recorded                             | not counted        | counted                           | counted                                |
| B         | 500    | a use recorded by hand, carries nothing                       | counted            | not counted                       | counted                                |
| C         | 300    | carries it and has a use                                      | counted            | counted                           | counted once                           |
| D         | 900    | carries it, not paid                                          | not counted        | not counted                       | not counted, listed on the code's page |
| E         | 700    | carries it on 2 August, when nobody held it                   | not counted        | "unknown"                         | the same                               |
| F         | 700    | row E after a person records a use on it                      | counted            | "unknown"                         | counted, no longer "unknown"           |
| G         | 400    | imported, code from a promo file, counted by Finance          | not counted        | not counted                       | counted                                |
| H         | 600    | a use on an unpaid typed invoice whose paid copy was imported | not counted        | not counted                       | counted                                |
| **Total** |        | A, B, C, F, G, H                                              | **3 sales, 1,500** | **2 sales, 1,300**                | **6 sales, 3,500**                     |

Finance's own total over the same rows is 6 sales and 3,500, before and after: `finance.counted_unit` is not touched, so
no month, ledger or partner total moves, July's real files included (they were not read again for this). `CODE-06` is
this table. Row G without the code's organisation in Settings is counted by nobody, in Finance and here, as before.

### Worth knowing

- Reading "the invoice itself carries the code" to take in imported sales is mine; look at it in the review.
- Finance's Ledger filtered by a code still lists only the sales that carry it, not the ones with a use alone.
- Campaign codes still have no row on the Discount codes page. Sales by code lists them.
- A sale whose cost is not known yet enters no profit on any of the five, as on the code's page. Sales by code, the partner's
  tab and the companies view took its whole revenue as profit before.
- The same code text held by two organisations in turn: a sale counts once under it, for the holder a person's use names
  (V820). It then leaves the page of the other holder.
- The partner's tab shows every sale of the codes it holds, also one recorded under another organisation.

## Row 71 — a typed total that differs from its lines

New invoice and Edit invoice refuse it in the Total box. The import is not touched. V821 says what an edit of an older
invoice may still do, and why the form holds the rule and not the database.

## Database

One file, `20261225201000_finance_one_rule_for_a_codes_sales.sql`: a new view and newer versions of `finance.sales_by_code`,
`finance.codes_list`, `finance.codes_detail`, `finance.codes_by_company` and `partner.company_summary`. No table, no change
to the shape of an `api.*` function, no registry sync. Compare these five when another branch changes one.

## Tests

`CODE-06` with nine breaks (rows I to L came with the review); `landing-63` and `landing-32` unit files with four breaks (`tests/sabotage/landing-100.mjs`); the
browser tests of Landing 63 and Landing 66, and `landing-100-arabic.alone.spec.ts` on a PC and a phone.
