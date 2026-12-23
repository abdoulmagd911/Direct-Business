# Landing 64 — Records that show or keep the wrong thing

23 Dec 2026 · base `04055fa` (Landing 62b) · target `v2/main` · branch `v2/h-landing-64-records-right` · by pull
request.

From the fix plan of 2 Dec (`egm-fix/FIX-PLAN-2026-12-02.md`): findings B7, B12, B14, B15, B16, F-03, F-15, F-16 and the
older R22 and R32. It follows V684 (new, this landing), V141 and V161 (Recently deleted and who may restore), V128 (one
request, one Undo), V454 (a private note is its author's alone), V464 (who a task goes to when nobody is named) and
V52 (the app says Partner).

## What each finding was on today's code, and what changes

| Finding | On `04055fa` | What changes |
| --- | --- | --- |
| **B7** A new task saved with the wrong Responsible (wrong data) | **Still there.** In Quick add, picking **myself** as Responsible was treated as "Default" and not sent. On a task for a partner or a project the database then named someone else — the project's owner, else the partner's account manager (V464). A manager who picked themselves got the team member. | The Responsible that is picked is the one sent, the person adding the task included. Only "Default" — nobody picked — leaves the choice to the database, and then the form still says who it went to (Landing 57). |
| **B14** Restoring a task does not restore its action items (wrong data) | **Still there.** Removing a TEST task removes its action items, its helpers and the reminder of its follow-up in one request. Undo brought all of them back; **Restore** in Recently deleted brought back the task alone. | A restore brings back what its removal took with it, in the same request: one Undo of the restore takes all of it away again. Not brought back: another record removed in the same request (five tasks removed together are five restores), a row removed earlier by hand, a sign-in or access row, and a row whose place a live one now holds. The same rule serves every kind of record, not tasks only. |
| **B15** A removed record's open question still shows under "Waiting on others" (wrong data) | **Still there**, under "Waiting on me" too. The row led to a page that is not there. | My day's two waiting lists hold questions on records that are still there. Restoring the record brings its question back, still open. Nothing is written. |
| **B16** Deleted My day notes never appear in Recently deleted (blocks work) | **Not reproduced as "never".** On a database built from today's code, a note its author removes from the note's page **is** listed in their Recently deleted, with Restore — tested for a note, an idea, a checklist, a meeting, a reminder, a team note and a workspace note. Three real faults sat beside it: (1) a note with **no title** was listed as a bare "My day note", with no words, so it could be neither recognised nor found by the page's search; (2) a note removed **with its reminder** came back without the reminder; (3) after removing a note, its page only said "This note is not there", with no way to where it went. Whether live showed something else on 2 Dec **cannot be told without the live site**. | (1) A removed note is named by the words My day shows for it: its title, else the first line of its words, else its first checklist line. (2) Restoring a note brings back the reminder removed with it. (3) The "not there" page has one button, **Open Recently deleted**. A database test now pins all of it, kind by kind. |
| **F-16** A partner typed but not clicked saves blank — "Contract signed with —" (wrong data) | **Still there.** The partner box is a search: words typed in it are not a choice, and the form saved without saying so. | While words sit in the box with no partner picked, the form is not saved: Save stays off in Log achievement, in the achievement made from a note and in the achievement's Edit; any other form holding the box is stopped by the browser's own check with the same sentence. Once the box is left, the line under it says: "Not chosen yet. Pick the partner from the list, or clear the box." |
| **B12** A removed achievement still shows until navigation (wrong data) | **Cannot tell without the live site.** By the code the list is read from the server each time. One real gap: removing a record moves to its list, and the "read again" asked for just before the move belongs to the page being left — the move drops it, so the list could be drawn from what the browser already held. | After such a removal (an achievement, a task) the list is asked to read again once the move has been asked for. |
| **F-03** Undo's stale rendering after a restore (wrong data) | **Cannot tell without the live site.** By the code every write and every Undo asks every open page to read again. | Recently deleted now also reads its own list again after a restore **and** after that restore's Undo, by its own step, so the row is back the moment the restore is undone. |
| **F-15** A code's revenue disagrees across surfaces (wrong data) | **Still there, by the code — not changed here; it needs the owner's word (below).** The Discount codes page counts a code's invoices by the **uses recorded** on it (`finance.code_use`: "Record a use"). Finance's sales by code and a partner's Finance tab count by the **code written on the invoice itself** when it was imported. An invoice that carries the code but has no recorded use, or a use recorded on an invoice that does not carry the code, is counted on one side and not the other. | Nothing. `finance.codes_detail` is **not** redefined in this landing. |
| **R22** A failed "after saving" step said "failed" though the save worked | **Already fixed** (`src/core/commands/command.ts`, `settle`): only the write decides the answer; a failure after it is logged and the write still reads as saved. | Nothing. |
| **R32** Removing an unanswered question kept its place taken | **Already fixed** on 13 Nov (`ASK-03`). | Nothing. `ASK-04` (new) is its neighbour, B15. |

Also in this landing, from the other lanes' notes: **the partner box said "Search organisations…"**. The box and every
My day sentence beside it now say **Partner** (eight sentences, English and Arabic).

## Decisions taken (please confirm or overrule)

1. **A picked Responsible always wins over the default**, the person adding the task included. "Default" is the only
   choice that lets the database name someone.
2. **A restore brings back what the same removal took**, for every kind of record (V684). The alternative — the task
   alone, then each step by hand — is what the finding was.
3. **A question on a removed record is hidden, not closed.** It comes back with the record.
4. **The link to Recently deleted is on every "note not there" page**, also for a note that never existed or is not
   the reader's: the page must not say which it is (V454). Recently deleted lists each person only what they may see.
5. **The Arabic words are drafts** for the Arabization pass: «الشريك» in the My day sentences, «لم يتم الاختيار بعد.
   اختر الشريك من القائمة أو امسح الخانة.», «افتح «المحذوفة مؤخرًا»».

## Needs the owner's decision

- **F-15 — which invoices count for a code?** Today there are two answers, and both screens are "right" by their own
  rule. Recommendation: **an invoice counts for a code when the invoice itself carries the code, or a use was recorded
  on it by hand — each invoice once — and every screen reads that one rule.** That is one shared rule behind four reads
  (`finance.codes_list`, `finance.codes_detail`, `finance.codes_by_company`, and Finance's sales by code with the
  partner's Finance tab). Changing `codes_detail` alone would make the code's own page disagree with the list beside
  it, so it was left as it is. It moves money figures on the Discount codes page, so it should be its own landing,
  with the Finance builder.
- **B16 on live.** Remove a TEST note as a TEST member, open Recently deleted from the profile menu, and say whether it
  is listed. If it is not, the cause is not in the code this landing could test; the live database's log of that
  removal is the next place to look.

## Database — forward-only

Migration `20261224015000_records_restore_whole_and_show_right.sql`:

- `core.restore_ticketed`, `work.open_asks` and `core.recently_deleted`: the statements the database held, word for
  word, with only the marked lines changed. No signature, grant or setting changes.
- Three small internal helpers are new — `core.first_line`, `core.belongs_to`, `core.restore_companions`. No request
  role may call them, so `supabase/grants.expected` is **unchanged**.
- Which rows belong to a record is read from the database's own links between tables, not from a list kept in the code
  (plus the one link that is not declared: the reminder of a follow-up note about the record).
- No table, column or row changes. No money figure can move. `database.types.ts` and `registry.json` are **unchanged**
  (the restore's answer gains one number, `restored_with`; the generated types say only "Json" for it).

Migration `20261224015100_my_removed_note_reads_as_not_there.sql` — **added at the merge rehearsal of 23 Dec**, after
this landing's browser test ran for the first time and failed: a note its author removed still opened at its own
address as if it were there (the whole note, with Save), because `my.note_get` answered a removed note to its author.
So B16's third fault, as written above, was not what the screen did, and the "not there" page with **Open Recently
deleted** was never shown to the person who had just removed the note. `my.note_get` again, word for word, with one
line changed: a removed note reads as not there, for its author too. It is still listed to its author alone in
Recently deleted and comes back by Restore or Undo. `DEL-07` gains one check; sabotage
`a-removed-note-still-opens-for-its-author`.

## Tests

- **Database** — `DEL-06` (a restore brings back what its removal took, and only that; one Undo takes it all back),
  `DEL-07` (every kind of removed note is listed to its author by its words, to nobody else; a note comes back with
  its reminder), `ASK-04` (a question on a removed record waits on nobody, and comes back with the record). Six
  sabotages: `a-restore-leaves-what-went-with-it`, `a-restore-brings-back-its-neighbours`,
  `a-restore-brings-back-what-was-removed-before`, `a-restored-note-comes-back-without-its-reminder`,
  `a-removed-note-without-a-title-has-no-name`, `an-open-question-waits-on-a-removed-record`.
- **Unit** — `landing-64-records-show-and-keep-the-right-thing` (6 tests, English and Arabic) and the Quick add rule in
  `quick-add-leaves-the-owner-to-the-default` (its promise turned round). Sabotages: `tests/sabotage/landing-64.mjs`
  (7); the older `tasks-owner-always-sent` planted exactly this fix and is now `tasks-my-own-pick-is-dropped`.
- **Browser** — `tests/e2e/landing-64-records-right.spec.ts` (three tests), sabotages
  `tests/sabotage/landing-64-e2e.mjs` (2).

## Simplicity gate (V633)

No new page, no new menu entry. One new button, on a page that had none ("Open Recently deleted" on a note that is not
there). One new line of words, shown only when a partner's name is typed and left unpicked.

## Files

`v2/supabase/migrations/20261224015000_records_restore_whole_and_show_right.sql`;
`v2/src/modules/tasks/rules.ts`, `screens/TaskRecord.tsx`; `v2/src/modules/my-day/screens/PartnerPicker.tsx`;
`v2/src/app/(app)/my-day/notes/[id]/page.tsx`; `v2/src/modules/settings/screens/RecentlyDeleted.tsx`;
`v2/src/modules/perf/screens/LogAchievement.tsx`, `AchievementFromNote.tsx`, `AchievementRecord.tsx` (the partner box's
"not picked" and the removal's re-read only); `v2/messages/en.json`, `ar.json` (nine sentences changed to say Partner
or reworded, two keys added: `pages.myDay.turn.pickFromList`, `pages.myDay.note.inRecentlyDeleted`); the tests above;
`docs/v2/DECISIONS.md` (V684) and this note.

## Verification (the builder's machine — a cloud container, plain Postgres 16, made-up data)

| Check | Result |
| --- | --- |
| Base is `v2/main` (`04055fa`) | yes |
| `pnpm typecheck` · `pnpm lint` · `pnpm format:check` · `pnpm checks` | exit 0 · exit 0 · exit 0 · 19 green |
| Unit tests (`pnpm test`) | 2,034 passed, 0 failed (268 files; 6 of the tests are new) |
| SQL suite, a database built from zero (323 migrations), plain Postgres 16 | 406 passed, 0 failed (`v2/main`'s 403 + `DEL-06`, `DEL-07`, `ASK-04`) |
| Sabotage — SQL: the 6 new ones | all red as they must be |
| Sabotage — unit: the 7 new ones and the one turned round (`tasks-my-own-pick-is-dropped`) | all red as they must be |
| Sabotage — unit, check and lint: every older one this change could have broken | run on Landing 68's head, which holds this landing: 424 sabotages, 427 target runs, all red as they must be |
| Browser test and its 2 sabotages | **written, not run here** — they need the Supabase stack. The automatic checks on GitHub run them. |
| The SQL suite on the Supabase stack, Supabase's advisors, the whole browser suite | **not run here** — GitHub runs them. |
| Seen on a screen | **no** — no browser was run here. B12, F-03 and the "never" of B16 need the live site (see the table above). |

## Live checks, after it is live — for Rocky (TEST users and TEST data only)

1. Tasks → Add task as TEST Manager: choose a partner whose account manager is TEST Member, choose **yourself** as
   Responsible, save. The task opens with you as Responsible.
2. As a TEST member: a TEST task with two action items and a helper → ⋯ → Remove. Profile menu → Recently deleted →
   Restore. Open the task: both action items and the helper are back.
3. Ask a colleague a question on a TEST task, then remove the task: My day → "Waiting on others" no longer lists it.
   Restore the task: it is listed again.
4. My day: a note with words but no title → ⋯ → Remove. The page says the note is not there, with **Open Recently
   deleted**; there the note is listed by its first line, and Restore brings it back.
5. KPIs → Achievements → Log achievement: type a partner's name and click elsewhere without picking. The line under
   the box says it is not chosen, and Save is off until you pick one or clear the box.
