# Landing 71 — wrong numbers and dates

23 Dec 2026 · base `v2/main` (`04055fa`, Landing 62b) · target `v2/main` · branch `v2/j-landing-71-numbers-dates` ·
by pull request.

From the fix plan of 2 Dec (`egm-fix/FIX-PLAN-2026-12-02.md`, "The November review … 42 findings routed"): the review's
R27, R28, R31 and R33. It follows V688 (new, this landing), V97 (what can change is a setting), V400 (a late entry),
V42 (the working week) and D20 (Riyadh's day).

The review's own text is not in the repository (not on `v2/main`, `pr417` or `pr418`): each finding was read from the
one line the plan gives it, then looked for on today's code.

## What each finding was on today's code, and what changes

| Finding | On `v2/main` (`04055fa`) | What changes |
| --- | --- | --- |
| **R27** The bell's "Mentions" count counts note mentions the Mentions tab never lists | **Already fixed** on 13 Nov (`20261113170000_notify_mentions_tab_and_failed_alerts.sql`): the tab's rows follow the same rule as its count. Held by `NTF-10`; the bell on screen reads both from one answer (`useNotifications.ts`). | Nothing. |
| **R28** A follow-up ticked late can be back-dated so it counts as on time | **Already fixed** on 13 Nov (`20261113120006_measure_follow_up_on_time_is_logged_in_time.sql`): a follow-up is on time only when its done day is on or before its due day **and** the tick was written down in time — the same rule a task follows (V400). Held by `MSR-03`. | Nothing. One thing stays as V400 has it: a tick dated back by no more than "late days" (Settings › Work, 14 today) is not "logged late", for a follow-up as for a task. See "Needs the owner's decision". |
| **R31** "Week starts on" exists as a setting, but the calendar and the weekly review hard-code Sunday | **Still there.** The database's own week read the setting (the weekly review's list, the weekly measures, Wrap up's Next week); no screen did. The Tasks calendar, the date box's calendar, the Next week choice and the weekly review's door on My day always counted from Sunday. After an admin moved the week start, the review listed one week and the calendars drew another, and Next week named a day the database did not save. | **The setting is kept and really used** (nothing removed). Every page is handed the week start with the other app-wide settings, and the four places above count from it. Left at Sunday, nothing changes for anyone. |
| **R33** six small items | Five **already fixed**, one **still there and not changed**: | |
| · an alert that fails inside the daily job is skipped without a word | **Already fixed** on 13 Nov (same migration as R27): the failure is one line in the change log, once a day per alert, and the other alerts still run. Held by `ALR-05`. | Nothing. |
| · the Thursday job runs in UTC, so a time before 03:00 Riyadh never rings | **Already fixed** on 13 Nov (`20261113140100_notify_weekly_unlogged_job_in_riyadh_time.sql`). Held by `WREV-03`. | Nothing. |
| · "Clear filters" shows when only a sort is set | **Already fixed** (`AchievementList.tsx`: a sort filters nothing, never brings up Clear filters, and Clear filters keeps it). | Nothing. |
| · the task's Edit compares trimmed notes with untrimmed ones | **Already fixed** (`TaskRecord.tsx`: a box is changed only when it differs as read **and** as trimmed). | Nothing. |
| · follow-ups behave oddly after a failed leg | **Already fixed** on 13 Nov (`TaskBulkAssign.tsx`: one leg at a time; a refused leg stops there, the box stays open with what is still to do, and a leg that went through is never repeated). | Nothing. |
| · status and due-date moves have no version check | **Still there, as built.** A status move (`api.task_status_set`), Wrap up's move to tomorrow or next week (`api.wrap_up`) and a snooze (`api.reminder_move`) do not say which version of the task they read: when two people move the same task from two stale screens, the later move wins. Each move is logged and has its own Undo; a typed edit (title, notes, due day in Edit) does carry its version and is refused on a real conflict. | **Not changed here** — see "Needs the owner's decision". It is not a wrong number or date, and closing it changes the signature of a door that several screens call, some of them changed by Landing 68 the same night. |

## What changes, in the owner's words

1. **Tasks → Calendar** starts each week on the workspace's day. Settings › Work, "Week starts on": Saturday, Sunday or
   Monday. Sunday today, so the calendar looks as it did.
2. **Every date box's calendar** (Due, Happened on, a reminder's day …) starts its weeks on the same day.
3. **Next week** — on the Due chips, on a reminder's When, and on Snooze — is the first working day of the workspace's
   next week, the day the database already used for Wrap up's Next week. A week that starts on a Saturday begins its
   work on the Sunday.
4. **The weekly review's door on My day**, once put away with its ×, comes back when the workspace's next week starts
   (it came back on Sunday, whatever the setting said).

## Decisions taken (please confirm or overrule)

1. **R31: use the setting; remove nothing.** It was safe: the setting's default is Sunday, the database already
   followed it, and a screen that is handed nothing still counts from Sunday.
2. **The screens read today's value** of the setting. The database's week reads the value in force on the day it is
   asked about (the setting is dated); for a week in the past the two can differ only if the week start was changed
   since.
3. **The week start rides on the read every page already makes** (`api.app_settings()`); no new read, no new door, no
   new setting.
4. **One older test changed, by one line**: `tests/unit/prefs.test.ts` builds the app-wide settings by hand; the type
   gained the week start, so the made-up value gained `week_starts_on: 'sunday'`. What the test checks is unchanged.
   **Three older sabotages follow the lines that moved** (`tasks-calendar-week-starts-monday` in `tasks.mjs`,
   `wrap-next-week-lands-on-the-wrong-day` in `daily-use.mjs`, `when-next-week-is-not-a-sunday` in `when-chips.mjs`):
   the line each one breaks now reads the workspace's week start, so each plants the same break — a week that starts a
   day late — in the line as it reads now, and still turns its own older test red. No test or check was loosened.
5. **No Arabic or English words were added.** The weekday headings are the browser's own for the language on screen.

## Needs the owner's decision

- **The weekend and review day when the week moves.** The weekend is Friday and Saturday, and review day is Thursday,
  in the code and in the database (the next working day, the Thursday bell, "Later" until Thursday). They fit a week
  that starts on Sunday. If "Week starts on" is ever set to Monday, the calendars and the weekly review follow, but
  the weekend and review day do not. **Recommendation:** leave the setting at Sunday (Direct works Sunday to
  Thursday). If the week is ever to move, make "Weekend days" and "Review day" settings first — a landing of its own.
- **R28, how late is late.** A follow-up ticked up to 14 days late and dated back to its due day still counts as on
  time, exactly as a task does (V400, "late days"). **Recommendation:** keep one rule for tasks and follow-ups; if 14
  days is too generous, lower "late days" in Settings › Work — one click, and it applies to both.
- **R33, two people moving one task at once.** **Recommendation:** close it in its own small landing after Landings
  64 and 68 are merged (the status door gains the version the screen read, as Edit has; a conflict then shows the
  box Edit already shows). Until then the later move wins, logged, with Undo.

## Database — forward-only

Migration `20261223160000_core_app_settings_carry_the_week_start.sql`: `core.app_settings()` again — the statement of
`20260930170038`, with one line added: the key `work.week_starts_on`, as it stands today. The same callers, the same
four keys with the same values, no signature or grant change: `supabase/grants.expected` and
`src/core/db/database.types.ts` are **not** touched. No table, no row, no setting added: **no registry sync**.

## Tests

- **Database** — `WEEK-01` (Sunday until set; the admin's day reaches a member and the server; a day the setting does
  not offer is refused; the weekly review's week starts on the same day; someone not signed in reaches nothing). Two
  sabotages: `app-settings-without-the-week-start`, `app-settings-week-start-from-the-registry`.
- **Unit** — `landing-71-the-week-starts-on-the-workspaces-day` (6 tests: the grid for three week starts over five
  months, the Tasks calendar, the date box, the door, Next week against the database's rule for every day of a week,
  the read of the setting) and `landing-71-the-app-settings-carry-the-week-start` (2 tests). Sabotages:
  `tests/sabotage/landing-71.mjs` (13).
- **Browser** — `tests/e2e/landing-71-week-starts-on.alone.spec.ts` (one test, run alone because it changes a setting
  of the whole app: Sunday, then Monday once set, for the Tasks calendar and the date box, then Sunday again);
  sabotages `tests/sabotage/landing-71-e2e.mjs` (3).

## Simplicity gate (V633)

No page, menu entry, button or setting added or removed for any role. Phone: the Tasks calendar lists days on a
phone, so the week start changes nothing there; the date box's popup keeps its size.

## Files

`v2/supabase/migrations/20261223160000_core_app_settings_carry_the_week_start.sql`;
`v2/src/core/settings/week.ts` (new), `app.ts`, `app-flags.tsx`; `v2/src/app/(app)/layout.tsx`;
`v2/src/modules/tasks/rules.ts`, `screens/TaskCalendar.tsx`; `v2/src/ui/DatePicker.tsx`;
`v2/src/modules/weekly-review/logic.ts`, `screens/WeekDoor.tsx`; `v2/src/core/prefs/week-door.ts` (a comment);
`v2/src/modules/my-day/when.ts`, `reminder-alert.ts`, `screens/WhenPicker.tsx`, `screens/QuickCapture.tsx`,
`screens/ReminderAlert.tsx`; the tests above; `v2/tests/unit/prefs.test.ts` (one line); `docs/v2/DECISIONS.md` (V688)
and this note.

## Verification (the builder's machine — a cloud container, plain Postgres 16, made-up data)

| Check | Result |
| --- | --- |
| Base is `v2/main` (`04055fa`) | yes |
| `pnpm typecheck` · `pnpm lint` · `pnpm format:check` · `pnpm checks` | exit 0 · exit 0 · exit 0 · 19 green |
| Unit tests (`pnpm test`) | 2,036 passed, 0 failed (269 files; `v2/main`'s 2,028 + 8) |
| SQL suite on `v2/main` itself, a fresh database from zero (322 migrations), plain Postgres 16 | 403 passed, 0 failed (the starting point) |
| `WEEK-01` and `SETS-03` on this branch, a fresh database from zero (323 migrations) | 2 passed, 0 failed |
| The whole SQL suite with this landing in it | run on Landing 72's head, which holds this landing: 406 passed, 0 failed (`GRANTS-01` to `05` and `REG-01` among them). **Not run on this branch alone.** |
| Sabotage — SQL: the 2 new ones, and the 4 older ones that re-issue the same statement or read the same setting | all red as they must be |
| Sabotage — unit: the 13 new ones, and the 3 older ones that were pointed at the moved lines | all red as they must be |
| Sabotage — every older unit, check and lint sabotage these landings could have affected | see the builder's report for how far this run got (the machine restarts every half hour; the run is long) |
| Every sabotage in the repository still finds the line it breaks | yes (`tools/sab_applies.mjs`: 0 no longer apply) |
| Browser test and its 3 sabotages | **written, not run here** — they need the Supabase stack, and the one stack this machine can hold was in use by the merge rehearsal. GitHub's checks run them. |
| The SQL suite on the Supabase stack, Supabase's advisors, the whole browser suite, the types check | **not run here** — GitHub runs them. This landing changes no signature, so `database.types.ts` is untouched. |
| Seen on a screen, at desk or phone width, in English or Arabic | **no** — no browser was run here. |

## Live checks, after it is live — for Rocky (TEST users and TEST data only)

1. Tasks → Calendar as a TEST member: the weeks start on Sunday, as before.
2. Settings › Work as the admin: "Week starts on" → Monday (give a reason). Tasks → Calendar as the TEST member: the
   weeks start on Monday, and each task is still on its own day.
3. New task → Due → the calendar button: the popup's weeks start on Monday too; the "Next week" chip names a Monday.
4. My day: put the weekly review's door away with its ×. It stays away until the next Monday.
5. Set "Week starts on" back to Sunday. Everything reads as before.
