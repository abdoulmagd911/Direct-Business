# Landing 93 — Finance: a real month matches Direct Payments

24 Dec 2026 · branch `v2/c-landing-93-match-direct-payments`, from 009990cd · decisions V549, V597, V598.

| Before                                                                | Now                                                                                       |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| A transaction and its billing invoice both counted                    | The sale counts once, whichever file comes first (V549)                                   |
| The expense of a transaction with no billing invoice was in no figure | It is the cost of its sale; one that is in no figure is listed in Checks, with why (V549) |
| The self-check said "Agrees" on a doubled month                       | It names the sale, or the invoice to look at before the transaction list is in (V549)     |
| Owed showed no imported invoice                                       | Published invoices that are not paid are stored and owed, once (V597)                     |
| With no client number in the file, every row was left out             | Names are suggested, a person ticks them; the rest is listed (V598)                       |
| Only .csv was read                                                    | .xlsx too (V598)                                                                          |
| Income by service split a sale by its billing invoice's lines         | By its own lines; a singular product finds its plural (V549)                              |

Menus: none added. Buttons: one, "Use the ticked names", shown only when a file has names to confirm.

## Good to know

- The first two were there before Landings 87 to 91: the same test fails on `v2/main` at d71032af.
- **For other modules:** what counts is `finance.counted_unit` (one row for each counted sale). To match an imported linked
  record `w` to a unit `u`: `u.id = w.id`, or `u.invoice_ref = w.invoice_ref`, or `u.transaction_ref = w.invoice_ref` when
  `w.transaction_ref is null`.
- Load the invoice file, then the transaction list, then the expenses. A billing invoice
  the file marks (tax invoice number, no sale branch) is never a sale, even with no list. One with no number yet cannot be told
  from a sale until the list is in: Checks says which invoices to look at.
- One column is added, `work.import_record.billing`. Rows stored before are marked when their file is read again.
- Ticked names are asked again with the next file. Recording a name as an alias of its organisation ends the question.
- VAT is as Direct Payments records it (V615); nothing here changes that.
- Products with no service yet read "No service" until Finance settings give them one.
- Nothing stored is rewritten by the migrations: the figures are read differently, and rows held before come in when their file is read again.
- An achievement's linked invoices read `finance.counted_unit` since the join (`perf.linked_units`, ACH-19).
  Known: a billing invoice linked before the transaction list is in reads only the first sale it bills afterwards, because the
  list takes over that row. Load the list first, then link.
- No new table, setting or list, so no registry sync.

## How it is proven

Every new test of what was wrong fails on 009990cd. Database: IMP-21, IMP-22, FCL-10, TWC-03, OWE-01, D24-03, HLD-02,
HLD-03, HLD-04. Without
a database: `landing-93-a-real-month-in-the-real-layout` and `landing-93-a-name-is-ticked-before-its-rows-are-imported`. Each rule
has a deliberate break that turns its test red. FND-09 asserted the double as right and was changed (V549). A real July was loaded
by a second reader at ce7a9091 and matched, through the import page on a PC and a phone; what came after it was tested with made-up
rows only.

## After the recheck of the real month

Cleared at fc08c18d. `20261225133300` came after it and changes no figure, only what Checks says: equal monthly fees raise no false
alarm, a sale answers for one billing invoice (`finance.billing_sales`), and an expense keyed to a billing invoice is listed. The
import page now says why an unpaid invoice adds no revenue. Tested with made-up rows only.
