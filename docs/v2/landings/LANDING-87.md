# Landing 87 — Finance: closed months, cancelled invoices, one invoice under one organisation

23 Dec 2026 · branch `v2/c-landing-87-finance-import-fixes`, from `v2/c-landing-86-reports-and-fast-boards` · decisions
V540 to V542.

Three faults found by testing access and Finance with made-up data.

| Before                                                                                     | Now                                                                                 |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Closing a month locked the invoices recorded here, not the imported ones                   | It locks both, on every screen, and lists every later change with its riyals (V540) |
| An invoice removed or given another date after the close left some tiles, or counted twice | It stays where it was counted, once (V540)                                          |
| An invoice cancelled after it was paid went on counting as revenue                         | It stops counting, and the import says the riyals before Confirm (V541)             |
| An older file could put an older status over a newer one                                   | It fills what is empty and overwrites nothing (V541)                                |
| Of one invoice over several transactions, one that arrived later stayed unpaid             | It takes its invoice's status, whatever the order of the files (V541)               |
| The same invoice imported for two organisations counted twice                              | The second is held, naming the organisation that has it (V542)                      |

An independent review then found four gaps in these fixes, closed on this branch:

| Case                                                                                                          | Now                                                                                             |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| An invoice a closed month kept came back dated in a later month, typed, imported again or as its transactions | It counts once, where it was kept, and the closed month lists the change (V540)                 |
| An invoice excluded or cancelled under the wrong organisation was refused under the right one                 | It comes in there; the first copy cannot start counting again beside it (V542)                  |
| A cancelled invoice and its replacement counted nothing when the transaction list came last                   | A transaction given another invoice number takes that invoice's status (V541)                   |
| A file with no Last Status At was taken as the newest without a word                                          | The preview warns, with how many stored invoices it touches and how many start or stop counting |

The Ledger also hid an imported row under the invoice recorded here only when both were in the days asked for; it now does
so whatever the month, as every other figure does.

Menus: none added. Buttons: none added. New words, in both languages: "Date
changed" under a closed month, two lines above the import preview, four reasons in it, and one refusal.

## Good to know

- The close is still for good: no month reopens (V620).
- A month closed before this landing keeps the snapshot it has. No row is rewritten or removed.
- Which service a closed month's revenue sits under still follows the product's service today. The month's total does not
  move.

- A cancelled invoice counts nothing at all, and refunds have no line of their own (V423, V475).
- An invoice first seen as cancelled is not stored, so an older file read after it can still bring it in as paid.
- An exclusion by a list rule (a whole organisation, a code) still holds an invoice out of another organisation; only a
  row a person excluded, or a cancelled one, lets it go.
- Three migrations: `20261224210000`, `20261224211000`, `20261224212000`. No registry sync.
- "Is the invoice older?" needs the export's Last Status At column. Without it the file read last wins, and the
  preview warns.

## How it is proven

Database: FCL-06 to FCL-08 and IMP-15 to IMP-17, with 24 deliberate breaks. Without a browser: two new test files and one
extended, with 9. Nothing here was opened in a browser, and no real export file was used.
