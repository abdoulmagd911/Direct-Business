# Landing 61 — The task shows the idea it became

15 Dec 2026 · base `eb69b3de` (Landing 59) · target `v2/main` · branch `v2/c-landing-61-idea-on-task` · by pull request.

Approved by the owner: his yes to Landing 61 of 15 Dec, repeated on a voice call ("do whatever you need to finalize
this"). It follows V665 (new, this landing), V433 (Turn into), V454 (a private note is its author's alone) and V625.

## What the review found, and a correction

The chain idea → task → achievement had its first link in the database but not on the screen: an idea turned into a task
left no trace on the task. (My review of 2 Dec also said the question "Routine or Achievement?" was unbuilt. That was
wrong: it exists as the Done strip for a done task linked to a partner or marked High priority — 12 such tasks on live
have never been answered. It is not changed here; see V665.)

## What changes

1. **The task's header shows where it came from**: the chip **From idea** (or **From note** for a plain note), with the
   note's title, opening the note. It appears on a task made by Turn into.
2. **Who sees it is unchanged.** It is the read achievements already use; a private idea is still its author's alone, so a
   colleague who may see the task is shown no note at all (tested).

**Not changed:** the Done strip's rule, who sets targets, and every other screen.

## Decisions taken

- **The two open questions were left at their current answers** (V665): the strip stays for partner-linked or High-priority
  tasks only; only an admin sets targets and the Responsible. Both are one decision away from changing.
- **The label follows the note's `idea` flag**, one fact added to `api.from_note`'s answer; the chip's other users
  (achievements, a partner's timeline) say "From idea" too when the note was an idea.

## Database

Migration `20261215110000_my_from_note_says_idea.sql` — forward-only: `my.from_note` again, with `idea` in its answer. No
row changes; the grants snapshot is unchanged.

## Tests

- Database `NOTE-16` (a task from an idea says so; a plain note is not an idea; a private idea is shown to nobody else).
- Unit `landing-61-a-task-shows-the-idea-it-became.test.tsx` (4 tests, both languages).
- Browser `landing-61-idea-on-task.spec.ts` (capture an idea → Turn into task → the chip says "From idea" and opens the
  idea; a plain note says "From note").
- Sabotages: `tests/sabotage/landing-61.mjs` (2), `landing-61-e2e.mjs` (1), and two database ones
  (`a-from-note-never-says-idea`, `a-from-note-shows-a-private-idea`), each proved red.

## Files

`v2/supabase/migrations/20261215110000_my_from_note_says_idea.sql`, `v2/src/modules/tasks/screens/TaskRecord.tsx`,
`v2/src/app/(app)/tasks/[number]/page.tsx`, `v2/src/modules/my-day/screens/NoteBits.tsx`, `v2/src/modules/my-day/types.ts`,
`v2/src/core/db/database.types.ts`, `v2/messages/en.json`, `ar.json`, the tests above, `docs/v2/DECISIONS.md` (V665) and this
note.

## Verification

- Full local checks, from `eb69b3de`: types, lint, format, structure checks (19 green), generated types and registry
  clean; unit 2,008/2,008; database 400/400; sabotage battery 912 sabotages, 0 failures.
- Browser: 589 passed, 10 skipped, **3 failed — all `color-contrast` in `screens-p3-7.spec.ts`** (the conflict dialog
  and the bell panel's axe checks, a spec this landing does not touch). Run alone, the bell-panel check failed on a clean
  copy of `v2/main` in 2 of 3 runs and on this branch in 2 of 3: **it is flaky on the base, not caused by this change**
  (the chip, the one migration and the wording do not reach the bell or the dialog). Left as it is — no test was loosened.
- CI: the pull request's run, 13 jobs.
