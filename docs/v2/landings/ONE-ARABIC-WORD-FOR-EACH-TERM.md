# One Arabic word for each term

24 Dec 2026 · branch `v2/c-arabic-words`, from `v2/c-next-joined-after-445` (700a63cd) · tracker row 105 · no pull request
of its own. Decision V826, which holds the table of the 26 words. **Taken on recommendation; the owner
can change any of them.**

## What changed

- About 340 Arabic texts in `v2/messages/ar.json`. The keys, their order and the English are the same.
- The Arabic names the database starts with (`20261225200000`): two file kinds, one saved word and one Vision block. A
  name somebody changed in Settings since is left as they wrote it.
- The words V490 already decided, Admin and Department, and the one spelling of tanween (ًا).

- Second reading, 31 Dec 2026, every English text of the 26 terms beside its Arabic: 14 labels that still said another
  word now say the word of the table (Pipeline, Checklist, Actual, Pass or fail, Evidence, Cost pending). The pass mark
  has one name, «درجة النجاح».

## Words kept on purpose

- «السجل المالي» is Finance's ledger and «سجل التعديلات» a record's history; «السجل الموحّد» stays the unified ledger.
- «الجهة» stays where it is not a partner: a government entity, an internal party, the two sides of a comparison,
  a contact («جهة اتصال»).
- «الربح الفعلي» stays beside the expected profit: «الربح المحقق» can read as realised profit, an accounting term.
  «مؤقت» stays for the temporary password.
- «قسم» stays for a section of a page, a report or an appraisal; «الإدارة» is the department.
- «معلقة» stays for a Finance row whose status is Pending.
- The tab «مساحة العمل» on My day was not the app's name. It now reads «الجميع».

## Files, exports and reports

- Exports and new files carry the new column headings. The loader still reads files with the old ones.
- Files already saved, and their names, are not touched.
- An issued report keeps its figures, its typed words, and the names of its sections, KPIs and indicators as they
  stood. The fixed labels around them (a column heading such as "Actual") were never part of the kept copy: they are
  drawn when the report is opened or downloaded, so an old report shows the new heading too. A file already downloaded
  stays as it is.

## To change a word back

Edit the texts in `messages/ar.json`, the list `RETIRED_ARABIC` in `scripts/checks/screen-words.mjs`, and the row in V826.
The four names in the database need a new migration.

## When joining

- A branch that adds a replaced word to `ar.json` turns the screen-words check red. Use the word in the table.
- `20261225200100` is a registry sync and must come last: run `npx tsx scripts/registry/sync.ts` again after joining.
