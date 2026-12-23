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

Menus: none added. Buttons: none added. New words, in both languages: "Date
changed" under a closed month, one line above the import preview, and four reasons in it.

## Good to know

- The close is still for good: no month reopens (V620).
- A month closed before this landing keeps the snapshot it has. No row is rewritten or removed.
- Which service a closed month's revenue sits under still follows the product's service today. The month's total does not
  move.

- One question is open, for the owner: how money given back on a cancelled invoice, or a fee kept on it, should show. Today a
  cancelled invoice counts nothing at all, and refunds have no line of their own (V423, V475).
- Three migrations: `20261224210000`, `20261224211000`, `20261224212000`. No registry sync.
- "Is the invoice older?" needs the export's Last Status At column. Without it the file read last wins, as before.

## How it is proven

Database: FCL-06, FCL-07, IMP-15 and IMP-16, with 13 deliberate breaks. Without a browser: two new test files and one
extended, with 7. Nothing here was opened in a browser, and no real export file was used.
