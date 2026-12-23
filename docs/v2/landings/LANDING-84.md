# Landing 84 — Nineteen more settings

23 Dec 2026 · branch `v2/c-landing-84-more-settings`, from `v2/c-landings-82-83` · no pull request · decisions V740 to
V749. The numbers are those of the list in `LANDING-83.md`. All nineteen are built; none turned out to be a bad idea.

## What changed

Each starts at what it was, so nothing changes until an admin changes it.

| #      | Setting                                             | Where              | Starts at                                              | Allowed                               |
| ------ | --------------------------------------------------- | ------------------ | ------------------------------------------------------ | ------------------------------------- |
| 4      | Today's Three: tasks in each group                  | Tasks              | 3                                                      | 1 to 10                               |
| 5      | Days before a due date when a task is urgent        | Tasks              | 2                                                      | 0 to 30                               |
| 6      | Days ahead My day looks for due tasks               | Tasks              | 7                                                      | 0 to 60                               |
| 3      | Done tasks that make a streak day                   | Tasks              | 3                                                      | 1 to 20                               |
| 7      | Done tasks to log as achievements                   | Tasks              | a partner's task, or High                              | on or off; any priorities of the list |
| 8      | Quick times for reminders                           | Tasks              | 08, 09, 12, 15, 17; morning 09:00; ends 17:30; 3 hours | 1 to 10 times; 1 to 12 hours          |
| 16     | The order of the kinds of task on My day            | Tasks › Task types | the order of that list                                 | the order box of the list             |
| 9, 19  | Snoozing a notification                             | App                | 08:00, 7 days, 30 days at most                         | 2 to 60 days; 9 to 365 at most        |
| 1      | Month the appraisal year starts                     | Targets            | April                                                  | any month                             |
| 12     | The first year, for plans, achievements and reports | Targets            | 2024                                                   | 2015 to 2100                          |
| 10     | When a new achievement may be a repeat              | Targets            | 12 months, 60% alike                                   | 1 to 60 months; 30 to 100%            |
| 11, 13 | Earlier years to look back on                       | Targets            | 2 for KPI pace, 2 for the evidence                     | 0 to 10                               |
| 2      | Unpaid invoices: where each age band ends           | Finance            | 30, 60, 90 days                                        | each after the one before             |
| 14     | Days before Payments figures count as not refreshed | Finance            | 2                                                      | 0 to 60                               |
| 15     | Commission kinds                                    | Finance (a list)   | the five there were                                    | add, rename, order, hide              |
| 17     | What an activity type counts as                     | Partners (a list)  | Call, Meeting                                          | a call, a meeting, neither            |
| 18     | What an outcome means                               | Partners (a list)  | the three there were                                   | chosen when the outcome is added      |

One value for everyone; admins only; a reason each time; each change in Activity. The database holds the limits too.

Menus: none added. Buttons: a "Change" button for each of the thirteen settings and the buttons of one new list, for an
admin; none for anyone else.

## The three that needed care

- **Appraisal year.** A change starts with the next year. An open or locked cycle keeps its dates, and no year starts
  inside one. The year at the change may be longer or shorter than twelve months; no day is lost.
- **Repeats and evidence.** The rule is read only when a new achievement is written. Nothing already marked is judged again.
- **Commission kinds, types and outcomes.** A record keeps what it was given. What a type counts as and what an outcome
  means are fixed once used: to change the meaning, add a new entry and hide the old one.

## Two things a person may notice

- On My day, Follow-up now comes before Meeting: that is the order the list in Settings already had.
- An outcome an activity uses can no longer be removed, only hidden. The count missed it before.

## To apply when this is merged

Migrations `20261224170000` to `20261224170300` and one registry sync, `20261224170400`, in this order.

## How it is proven

Database: MORE-01 to MORE-08. Screens: `landing-84-the-values-the-screens-count-with`. Browser, desktop, phone and Arabic:
`landing-84-more-settings.alone`. Each new rule has a deliberate break that turns its test red. Older breaks whose
function or line was rewritten were moved to today's text and are red again.
