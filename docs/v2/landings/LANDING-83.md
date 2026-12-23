# Landing 83 — Fixed numbers as settings

23 Dec 2026 · branch `v2/c-landing-83-fixed-numbers-as-settings`, from `v2/c-landings-75-81-pages` · no pull request ·
decisions V735 to V739.

## What changed

Three fixed things became settings. Each starts at what it was, so nothing changes until an admin changes it.

| Setting           | Where                               | Starts at                                  | Allowed                                |
| ----------------- | ----------------------------------- | ------------------------------------------ | -------------------------------------- |
| Weekend days      | Settings → Work                     | Friday, Saturday                           | 1 to 6 days                            |
| Weekly review day | Settings → Work                     | Thursday                                   | any day                                |
| Sign-in lock      | Settings → People & access → Access | 5 wrong passwords, 15 minutes, 20 attempts | 3 to 10, 10 to 60, 10 to 40; never off |

One value for everyone; admins only; a reason each time; each change in Activity, in words. The database refuses what is
outside the limits, not only the screen.

Menus: none added. Buttons: three "Change" buttons for an admin, none for anyone else.

## Good to know

- On the day a new weekend starts, the screens use today's weekend for the days ahead; the database uses each day's own.
  They can differ only for a change dated in the future, until its day comes.
- The job behind the weekly reminder now runs every hour and does nothing outside the set day. It ran two days a week.
- One migration and one registry sync, both to be applied when this is merged: `20261224150200`, `20261224150300`. Joined with
  Landing 82, one more sync closes the line: `20261224160200`.

## How it is proven

Database: DAYS-01, RVDAY-01, LOCK-04 (22 deliberate breaks). Screens: `landing-83-fixed-numbers-are-settings` (23).
Browser, desktop, phone and Arabic: `landing-83-fixed-numbers-as-settings.alone` (3). Eleven older breaks were pointed
at the new lines and are red again.

## The sweep: other fixed things a team may want to change (nothing below is built)

`v2/src` and all 1,417 database functions were read once by pattern (periods, limits, lists, words, weights). Left out on
purpose: screen sizes, waiting times of the network, word lengths, page sizes of long lists that already have "Show
more", and states the rules are built on (task meanings, appraisal steps).

### A setting is recommended

| #   | Fixed today                                                                              | File                                                                                                 | What it decides                                                                                                               |
| --- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1   | April                                                                                    | `perf.appraisal_cycle_start`, `report.year_of`; `Overview.tsx`, `appraisal/setup.ts`                 | The month the appraisal year starts: evidence, and the year of an appraisal report                                            |
| 2   | 0–30, 31–60, 61–90, over 90 days                                                         | `finance.ageing`; `finance/checks.ts`                                                                | The bands unpaid invoices are grouped in                                                                                      |
| 3   | 3 tasks a day                                                                            | `work.streak_of`                                                                                     | How many done tasks make a streak day                                                                                         |
| 4   | 3 tasks                                                                                  | `my.my_three`; `my-day/logic.ts`                                                                     | How many tasks stand in each group of Today's Three                                                                           |
| 5   | 2 days                                                                                   | `my.my_three`; `my-day/logic.ts`                                                                     | From when a task is "urgent"                                                                                                  |
| 6   | 7 days                                                                                   | `my.my_tasks`                                                                                        | How far ahead My day looks for tasks that are due                                                                             |
| 7   | "High" priority or a partner                                                             | `work.weekly_unlogged_list`; `tasks/rules.ts`                                                        | Which done tasks are asked to be logged as an achievement. It is by the priority's key, so a new top priority would not count |
| 8   | 08:00, 09:00, 12:00, 15:00, 17:00; morning 09:00; day ends 17:30; "Later today" +3 hours | `my-day/when.ts`                                                                                     | The time chips, and the hours "Tomorrow" and "Later today" stand for                                                          |
| 9   | 08:00; 7 days                                                                            | `my-day/when.ts`                                                                                     | When a snoozed notice comes back, and how long "for a week" is                                                                |
| 10  | 12 months; 0.6 likeness                                                                  | `perf.repeats_for`; `perf.repeat_threshold`                                                          | When a new achievement is flagged as a possible repeat. The 0.6 already looks for a setting that nobody ever defined          |
| 11  | 2 years                                                                                  | `perf.appraisal_evidence`                                                                            | How far back an appraisal may take evidence from                                                                              |
| 12  | 2024                                                                                     | `perf.plan_add`, `perf.plan_open`; `TargetsScreen.tsx`, `AchievementRecord.tsx`, `ui/grid/source.ts` | The first year that can be opened. The Overview already has this as a setting; the others should read the same one            |
| 13  | This year and the two before                                                             | `perf.kpi_pace`; `KpiPace.tsx`                                                                       | The years KPI pace offers. The rule says any year from 2024                                                                   |
| 14  | 2 days                                                                                   | `finance/figures.ts`                                                                                 | When figures from Payments are called "not refreshed"                                                                         |
| 15  | airlines, provider, cashback, study abroad, other                                        | `finance.commission_set`, table check; `finance/deal-type.ts`                                        | The kinds of commission                                                                                                       |
| 16  | meeting, call, follow-up, request, report, document, site visit                          | `my-day/logic.ts`                                                                                    | The order kinds of task are listed in on My day. The list in Settings has an order of its own; use that                       |
| 17  | "call" and "meeting" by their keys                                                       | `measure.work_meeting_notes_on_time_items`, `measure.work_pipeline_updates_items`; `TurnDialogs.tsx` | Which activities count in two KPI measures. A renamed or new type is not counted                                              |
| 18  | meeting set, demo set, demo held                                                         | `partner.activity_outcome` check                                                                     | What an activity's outcome may count as                                                                                       |
| 19  | 30 days                                                                                  | `notify.snooze`                                                                                      | The longest a notice can be put off                                                                                           |

### A setting is possible, but not worth it now

| #   | Fixed today                                                             | File                                                                 | Why not                                                                                                                                      |
| --- | ----------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 20  | prospect, active, at risk, lost                                         | `partners/types.ts`, table check                                     | Names can be reworded; other rules hang on the four                                                                                          |
| 21  | on track, at risk, off track; planned, active, on hold, done, cancelled | `projects`, table checks                                             | Project statuses are already added and named by clicks; these are what they count as                                                         |
| 22  | prepaid, postpaid, tender, promo                                        | `finance/deal-type.ts`, table check                                  | They come from Payments                                                                                                                      |
| 23  | text, number, date, person, list, link                                  | Pipeline, Projects                                                   | Kinds of field need code each                                                                                                                |
| 24  | 1, 3, 6 or 12 months                                                    | `report.kind` check                                                  | The periods that divide a year                                                                                                               |
| 25  | 06:00, 05:50, 00:05                                                     | scheduled jobs                                                       | The hour morning notices are made. Move them only if somebody asks                                                                           |
| 26  | 20 rows a block; 50 comments mentioned; 12 rows a slide                 | `overview/types.ts`, `CommentExtras.tsx`, `pptx.ts`                  | Limits that protect the page; the rows themselves are already set by clicks                                                                  |
| 27  | 200 or 500 rows read, 100 notices                                       | tasks, achievements, partners, activity pages; `useNotifications.ts` | A limit of the reading, not a choice. Where a team outgrows it the answer is "Show more"                                                     |
| 28  | Saturday, Sunday or Monday                                              | `core/settings/week.ts`                                              | The days a week may start on; three cover the region. It still offers a department a day of its own, which nothing reads: take that box away |

### Should stay fixed

| #   | Fixed today                      | File                                                 | Why                                                                                                                         |
| --- | -------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 29  | 10 characters                    | `core/auth/password-rules.ts`                        | The shortest password. The hosted sign-in has the same rule, set by the owner there: two places to change would drift apart |
| 30  | 10 minutes; 60 seconds           | `core/auth/actions.ts`; `SignIn.tsx`                 | The life of a sign-in code and the wait for a new one; the code door is off                                                 |
| 31  | 4.5 to 1                         | `core.accent_problem`                                | The contrast every accent must reach to be read                                                                             |
| 32  | The words that mean paid, or not | `finance/finance-math.ts`                            | The database has this list in Settings, and nothing on the screens reads this older copy any more: remove it                |
| 33  | manager, head, admin             | `ui/shell/nav.ts`, `finance.credit_limit_can_change` | Who is management by role. Access per page is already set by clicks                                                         |
