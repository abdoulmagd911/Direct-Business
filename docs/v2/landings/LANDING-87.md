# Landing 87 — Finance: closed months, cancelled invoices, one invoice under one organisation

23 Dec 2026 · branch `v2/c-landing-87-finance-import-fixes`, from `v2/c-landing-86-reports-and-fast-boards` · decisions
V540 to V542.

Three faults found by testing access and Finance with made-up data.

| Before                                                                                     | Now                                                                                 |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Closing a month locked the invoices recorded here, not the imported ones                   | It locks both, on every screen, and lists every later change with its riyals (V540) |
| An invoice removed or given another date after the close left some tiles, or counted twice | It stays where it was counted, once (V540)                                          |

Menus: none added. Buttons: none added. One new word under a closed month, in both languages: "Date changed".

## Good to know

- The close is still for good: no month reopens (V620).
- A month closed before this landing keeps the snapshot it has. No row is rewritten or removed.
- Which service a closed month's revenue sits under still follows the product's service today. The month's total does not
  move.

## How it is proven

Database: FCL-06 and FCL-07, with 7 deliberate breaks.
