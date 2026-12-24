# A removed note reads as not there, for its author too

24 Dec 2026 · branch `v2/c-removed-note-not-there`, from `v2/c-next-joined-after-445` (700a63cd) · tracker row 44 · no pull
request of its own. Decision V825; V826 to V829 were not used.

## What a person gets

Someone who opens the address of a note they removed (an old tab, a saved link, the browser's Back) now reads "This note
is not there", with **Open Recently deleted**, where the note is listed and can be restored. Before, the whole note
opened with Save, as if it had never been removed.

**This is the recommended answer, not the owner's own words.** The same change was in Landing 64 and was taken out on
23 Dec to wait for a word. Looked for and not found: a newer decision that says otherwise.

## What changes

- Migration `20261225195000_my_day_a_removed_note_reads_as_not_there.sql`: one line of `my.note_get`. No table, setting,
  row or permission.
- No screen or wording changes: the page and its button are Landing 64's.

## Tests

- Database: DEL-07 asks for the removed note at its own address, as its author. Deliberate break
  `a-removed-note-still-opens-for-its-author`.
- Browser: `landing-64-records-right.spec.ts` now opens the address of the note just removed, instead of an address that
  never existed, goes to Recently deleted, restores it and opens it again. A new test removes a note on its own page:
  the page says it is not there at once, and Undo opens it again. Both are red with the old line put back.

Run here: 18 nearby database tests, the deliberate break (red as it must be), and 18 browser tests of notes and My day on
a local copy. Not run: the whole database suite and the full browser suite.

## To look at on the live site

My day, open a note, ⋯, Remove, then the browser's Back: the note is not there, and the button leads to it in Recently
deleted.
