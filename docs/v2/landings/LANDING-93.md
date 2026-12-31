# Landing 93 — The HR number, and an appraisal item tied to an achievement category

24 Dec 2026 · base `v2/c-decision-numbers` (`037fcf8c`) · target `v2/main` · branch
`v2/c-landing-93-hr-number-and-item-category` · tracker rows 86 and 87 · decisions V750 to V754.

## What changes

1. **HR number** (V750). On a person's record (Edit, and the details beside it), in Add a person, and in the search of
   Settings › People. Refused in words when somebody else has it. The HR file's first column is the HR number, and the
   Scoring view says how many people in the file just taken have none.
2. **A tied item** (V751). "Counts achievements in" on an item of a template or a cycle. The appraisal shows
   "Problem solving · 3 counted · View them" under the item; the link opens the person's evidence of that cycle at the
   category. It scores nothing. The counts are stored at the lock.
3. **A locked cycle** (V752). Its items and corporate figures are refused by the database on every road, Undo included,
   and the set-up no longer offers the corporate figure there.
4. **A locked appraisal keeps its result** (V753, found by the review). Its scores, grade bands and evidence list are
   stored at the lock. The points table, name, dates and pass mark behind it are refused a change, Undo included. The
   set-up marks such a table Locked, and the edit of such a cycle offers only whether it takes new appraisals.
5. **An appraisal's records carry their own rule** (V754): the person, who evaluates them, and admins, in the log and a
   record's history as on the page.

## Database

Five migrations: `20261225135000_core_person_hr_number.sql`, `20261225135100_appraisal_item_category.sql`,
`20261225135200_appraisal_result_kept_at_the_lock.sql`, `20261225180000_appraisal_a_record_is_its_readers_only.sql` and the
registry sync `20261225193100`. New columns
only: `core.person.hr_number`, `appraisal.template_node.category_code`, `appraisal.cycle_node.category_code`,
`appraisal.appraisal.evidence_locked` and `result_locked`. No new table, so the reset list does not change; no new door.

## Tests

`PPL-06`, `APR-05`, `APR-06`, `APR-07`, `tests/unit/appraisal/landing-93-…`, `tests/e2e/landing-93-….alone.spec.ts` (PC, phone, Arabic), and
twenty deliberate breaks.

## Not here

- An HR number cannot be loaded from a file: it is typed for each person.
- An appraisal locked before this landing counted nothing, and shows nothing.
- A spreadsheet program may drop a zero in front of a number when it opens the file; the file itself has it.

V810 came after the join: `20261225195000` makes the self-check name a sale typed here under a billing invoice's number (TWC-04). It
changes no figure. An imported sale beside a typed one of another kind or with no client was already named (V544). `20261225195100` lists
a sale cancelled here whose imported row is paid (V811, HLD-05); which status stands is the owner's to decide.

`20261225205000` makes an expense the same one from a CSV and from an Excel file, and two equal ones two when their file tells them
apart (V833, V834, CKY-02); it adds the column `work.import_line.alike`. Reading an expense file again puts right what an earlier
read had taken as one. `20261225205100` lists in Checks what an invoice adds to its listed sales and an imported expense whose sale is
recorded here (V835, V836, HLD-06); it adds the column `work.import_record.invoice_total_sar`. It moves no figure. An amount
of an invoice file that cannot be read holds its invoice on that row (V837); no database part.

## Newer files of Direct Payments (V851 to V853)

- "Proforma Date" is read as the creation date. A file without a column its figures need is not read, and the page names the column.
- What was guessed before when a column was missing, and stops the file now: the creation date (payment date, then generate date); Invoice Total (the sum of the items); Item Total, Product and Name (a wallet top-up was not seen); Invoice Status (taken from the receipt's words); Last Status At (an older file could replace a newer status); Invoice Number and Sale Branch (a billing invoice could count as a sale); an expense's Approval/Rejection Date and Created At (different expenses taken for one, or for two).
- Not stopped on purpose: a transaction list without AMOUNT (SAR) and CREATED AT. Each sale's own row of the invoice file gives both. A listed sale with no row of its own then takes its invoice's amount and day.
- Missing and still not stopped, for no figure is worked out from it: an expense's Merchant and ID Reference (two equal expenses may then be listed in Checks), Payment Status, customer e-mail, client number (each name is then ticked by a person), branch, salesman.
- The setting `import_map` is not what these pages read with: a column renamed again needs its new name in `src/modules/imports/signatures.ts`.
- One database file, `20261225213000`: a function only, no table, no stored row changes. V853.
