# Finance right after a large file, and an invoice paid after its month was closed

31 Dec 2026 · branch `v2/c-finance-undo-and-late-payment`, from `v2/c-round-after-448` (0892cdc1) · decisions V887 and V888;
V889 was not used.

| Before                                                                                                          | Now                                                           |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Right after a large file an Undo, the Overview, the Ledger and Checks could be refused as too slow for a minute | They answer as they do a minute later                         |
| An invoice typed here and paid after its month was closed still showed its amount under Remaining               | 0 remaining, all of it received; the closed month is the same |

Menus: none added. Buttons: none added. No screen changed.

## Why it was slow

The database plans a read from its last count of a table. When `work.import_record` was last counted while nearly empty, it
expected one sale and compared all of an organisation's sales with each other. It counts again by itself, about a minute later.

Measured on a local copy with 12,000 made-up sales just read:

| Read, the count taken while the table was empty | Before             | After |
| ----------------------------------------------- | ------------------ | ----- |
| The check an Undo asks twice, one organisation  | 50 s               | 0.3 s |
| Overview, about 300 organisations               | stopped after 12 s | 0.2 s |
| What needs attention                            | stopped after 12 s | 0.2 s |
| Ledger of the year                              | stopped after 12 s | 1.0 s |

Counting again takes under 0.05 s. It happens when the number of sales has doubled, or when one file of more than 200 brought
more than half of them. The second is for a load that was taken back and is read again: its number stays behind, so the sales
look counted when they are not.

## Good to know

- A sale typed on a monthly invoice is paid with it: when that invoice is paid after the close, the sale shows 0 remaining and
  "Paid after its month was closed", as Owed and the late changes already said.
- Two database files, `20261225230000` and `20261225230100`: one new function nobody can call from outside, a setting on two
  functions, and `work.import_apply` and `finance.unified_ledger_core` with the same signatures. No table, right or figure changes.
  Whoever writes `finance.twice_now` or `finance.refuse_twice` again has to give them both settings again.
- Not new and not changed here: Checks for a whole year takes about 9 s with 12,000 sales, also when the count is right; 2 s with
  4,000. It compares the sales of an organisation with each other to find one that may be billed twice.
