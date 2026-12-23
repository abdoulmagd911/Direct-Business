# Landing 65 — Who may write

23 Dec 2026 · base Landing 62e (`02b36d5c`) · target `v2/main` · branch `v2/c-landing-65-who-may-write` · by pull
request.

Ordered by the owner on 22 Dec 2026 ("the stress-test fix plan of 2 Dec … run it in order") and again on 23 Dec
through the master session: "(a) Landing 65, who may write (F-02, B13, B10 and the older R3, R4, R5, R10, R12)". The
plan is `egm-fix/FIX-PLAN-2026-12-02.md` on the notes branch. It follows V671 (new, this landing) and the owner's rule
of 22 Nov that a Viewer sees everything and edits nothing (XTR-07).

## What was checked, and what was still true

Each finding was first checked against the code as it stood on 22 Dec, before anything was changed.

| Finding | Still true? | What this landing does |
|---|---|---|
| F-02 A Viewer can comment on a partner | Yes | Fixed: a comment takes Own or more on the record |
| B13 A Viewer can open /tasks/new | Yes, on screen (the save was refused) | Fixed: a plain line instead of the form |
| B10 A TEST user's session went back to Admin twice, unprompted | Not an app fault | Explained, nothing changed (below) |
| R3 An editor moves a task into any team | No, closed 13 Nov (TSK-06) | A sabotage now proves the test can fail |
| R4 A person's record takes a leaving day and skips the leaving steps | Partly | Fixed at the door |
| R5 A task is handed to someone who cannot see it | No, closed 13 Nov and 22 Nov (TSK-06) | A sabotage now proves the test can fail |
| R10 Partner card counts and supplier-side contacts shown to readers who cannot see them | No, closed 13 Nov | Nothing |
| R10 An achievement logged from a task that is not the logger's | No, closed 13 Nov (ACH-13) | A sabotage now proves the test can fail |
| R10 The unlogged-tasks list asks nobody who is calling | Partly: unreachable, but granted | The grant is taken away |
| R12 Move, the contract menu and Revert shown to people the database refuses | No: each is drawn by the rule its door applies | Nothing |

## What changes

1. **A comment on a partner takes Own or more** on the page of one of its sides (Clients, or Suppliers & partners).
   A Viewer, and a member an admin set to View, read the comments and see "You can read the comments on this record";
   no comment box, no question, no decision mark. The owner and colleagues at Own write as before. Tasks,
   achievements and notes keep their rules.
2. **/tasks/new for someone who reads Tasks and may not add one** (a Viewer starts with no access to Tasks at all,
   V217; this is a Viewer, or anyone else, whom an admin set to View there — as the TEST Viewer was) shows one line — "You can read tasks, but adding one needs more
   access. Ask an admin if you should have it." — and a Close button, on a desktop and on a phone, in English and
   Arabic. The + menu never offered Task to them; this covers an old link or a typed address.
3. **A leaving day of today or earlier** written straight on a person's record is refused at the door with "Today or
   earlier: use Mark as left — it hands their work over and signs them out". The screen already said so; the door now
   agrees. A day still to come, and a correction or clearing for someone who has already left, are accepted.
4. **The unlogged-tasks list** can no longer be called by a signed-in person; the screens that use it go through the
   door that passes the caller, and keep working.

## B10, looked into before fixing

"Sign in as test user" (V656) does not sign in a second person: it marks the admin's own sign-in as switched, and every
tab of that sign-in follows it. A switch ends only when someone presses Back to my account or Switch test user in one
of those tabs, when the admin signs in again, or when the TEST user is switched off. The production log for 2 Dec was
read (read-only): every "switch started" line that day has its "switch ended" line — 71 of each between 06:40 and 12:00
Riyadh time, most a few seconds to a few minutes apart, the pattern of several testers taking turns on one admin
sign-in. Nothing ended a switch without a press. The cure is in how a test round is run — one sign-in per tester —
and nothing in the app is changed.

## Database

One migration, `20261223030000_access_who_may_write.sql`. It replaces two functions and takes one grant away:

- `work.comment_may_write(text, uuid)` — every record other than a task, an achievement and a note asks for
  `authz.record_level(...) >= 'own'`.
- `core.person_update(uuid, jsonb, int, text)` — refuses `left_on` of today or earlier for someone who has not left
  (after the write, so "holds open work" is still said first; the refusal undoes the write).
- `revoke execute on function work.weekly_unlogged_list(uuid, boolean) from authenticated` (and the line leaves
  `supabase/grants.expected`).

No table, column, setting or API signature changes; the generated types are unchanged.

**For the other lanes:** if another landing also replaces `work.comment_may_write` or `core.person_update` with a later
migration stamp, it must carry these lines, or this rule is silently undone. WMW-01 goes red if that happens.

## Tests

- Database: `supabase/tests/access/WMW-01` (new, 27 checks). Sabotages, each proved red: `a-viewer-comments-on-a-partner`,
  `a-leaving-day-skips-mark-as-left`, `a-leaving-day-cannot-be-corrected`, `anyone-reads-anyones-unlogged-tasks`
  (WMW-01); and for the rules closed earlier, `a-task-is-moved-into-another-departments-team`,
  `a-task-goes-to-someone-who-cannot-see-it` (TSK-06), `an-achievement-is-logged-from-a-colleagues-task` (ACH-13).
- Unit: `tests/unit/tasks/landing-65-a-reader-is-told-adding-a-task-is-not-theirs.test.tsx` (4 tests); sabotages
  `l65-a-reader-gets-the-new-task-form`, `l65-own-is-not-enough-to-add-a-task`, proved red.
- Browser: `tests/e2e/landing-65-who-may-write.spec.ts` (2 tests, desktop and phone width); sabotage
  `e2e-l65-a-viewer-gets-the-new-task-form`.
- One older unit test's stand-in person (`someone-in-no-team-without-assign-is-told-why`) is given Own on Tasks — the
  level everyone that rule is about holds; its checks are unchanged.

## What is left open

1. A person at View on Clients who is named owner of a partner reads its comments and writes none, like every Viewer.
   If the owner of the app wants owners to comment whatever their level, that is one line and a new decision.
2. In `work.task_create`, a task made for an owner in another department takes that owner's team without asking whether
   the maker can see it afterwards. It belongs with the Tasks lane's Landing 64 (wrong Responsible) and is left to it.
3. On the live site after merge: as the TEST Viewer, /tasks/new and a partner's Discussion, desktop and phone; as the
   TEST Admin, a leaving day of today on a TEST person's record.
