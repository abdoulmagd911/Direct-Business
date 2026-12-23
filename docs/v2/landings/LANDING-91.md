# Landing 91 — Finance: one document counts once, and what the import keeps

23 Dec 2026 · branch `v2/c-finance-follow-ups`, from `v2/c-landing-87-finance-import-fixes` · decisions V543 to V548.

| Before                                                                                                      | Now                                                                                                     |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| An invoice kept by a closed month under the wrong organisation, then typed for the right one, counted twice | It counts once, and the closed month lists the change (V544)                                            |
| Taking an exclusion back could bring a copy back beside the one that counts                                 | Refused, naming the number and the organisations, until the other copy is excluded (V544)               |
| The self-check said "Agrees" while one number counted twice                                                 | It names the number and the riyals too much (V544)                                                      |
| Undo on a Finance entry had a rule of its own                                                               | It follows the rule of the edit (V545)                                                                  |
| An invoice first seen as cancelled left nothing behind, so an older file brought it in as paid              | Its status is remembered, and the older file is held (V546)                                             |
| Imported invoices kept only their figures; an expense was one sum                                           | Customer, client number, branch, salesman, each line and each expense with its supplier are kept (V547) |
| All imported revenue was "Not split by line" in Income by service                                           | It sits under the service of its product (V547)                                                         |

Menus: none added. Buttons: none added.

## Good to know

- An invoice typed with no organisation, or for another one in an open month, while the import counts too, is not dropped
  by itself: the self-check names it for a person to settle.
- A file with no Last Status At leaves no time to compare, so an older file can still follow it. The preview warns.

## How it is proven

Each new test fails on Landing 87 as it stands. Database: FCL-09, IMP-18, TWC-01, TWC-02 and OWN-03, with 11 deliberate
breaks. Without a browser: three more cases, with 3. Nothing here was opened in a browser, and no real export file was used.
