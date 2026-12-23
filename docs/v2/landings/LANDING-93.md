# Landing 93 — The HR number, and an appraisal item tied to an achievement category

24 Dec 2026 · base `v2/c-decision-numbers` (`037fcf8c`) · target `v2/main` · branch
`v2/c-landing-93-hr-number-and-item-category` · tracker rows 86 and 87 · decisions V750, V751, V752.

## What changes

1. **HR number** (V750). On a person's record (Edit, and the details beside it), in Add a person, and in the search of
   Settings › People. Refused in words when somebody else has it. The HR file's first column is the HR number, and the
   Scoring view says how many people in the file just taken have none.
2. **A tied item** (V751). "Counts achievements in" on an item of a template or a cycle. The appraisal shows
   "Problem solving · 3 counted · View them" under the item; the link opens the person's evidence of that cycle at the
   category. It scores nothing. The counts are stored at the lock.
3. **A locked cycle** (V752). Its items and corporate figures are refused by the database on every road, Undo included,
   and the set-up no longer offers the corporate figure there.

## Database

Two migrations: `20261225135000_core_person_hr_number.sql` and `20261225136000_appraisal_item_category.sql`. New columns
only: `core.person.hr_number`, `appraisal.template_node.category_code`, `appraisal.cycle_node.category_code`,
`appraisal.appraisal.evidence_locked`. No new table, so the reset list does not change; no new door and no registry change.

## Tests

`PPL-06`, `APR-05`, `tests/unit/appraisal/landing-93-…`, `tests/e2e/landing-93-….alone.spec.ts` (PC, phone, Arabic), and
eleven deliberate breaks.

## Not here

- An HR number cannot be loaded from a file: it is typed for each person.
- An appraisal locked before this landing counted nothing, and shows nothing.
- A spreadsheet program may drop a zero in front of a number when it opens the file; the file itself has it.
