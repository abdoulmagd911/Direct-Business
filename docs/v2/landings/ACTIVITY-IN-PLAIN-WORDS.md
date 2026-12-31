# Activity in plain words, and three small faults

31 Dec 2026 · branch `v2/c-plain-words-in-activity`, from the head of pull request 448 · decisions V871 to V875. Found by a
signed-in walk of the daily work pages.

| Before                                                                                     | Now                                                                      |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Activity and History said "appraisal_score added" or "draft → active" for 24 kinds         | Plain words in English and Arabic, for the kind, its fields and choices  |
| Marking somebody as left read "Task changed: Responsible" and opened a task                | "Test Leaver marked as left", and it opens the person; its Undo likewise |
| A refused Mark as left closed the window, and everything typed was lost                    | The window stays, with the day, the person and the reason                |
| The weekly review said "Everything this week is logged." above a routine task that was not | "Nothing left to log this week.", with Show routine tasks beside it      |
| Somebody who could not open the task could be made its helper                              | Refused in words, as Hand over and Ask do                                |

Menus: none added. Buttons: Show routine tasks, already there, now also stands beside the new line.

## Good to know

- One migration, `20261225223000`: `work.task_helpers_set` with one more check, the one the task's own page makes. No new table, setting or grant.
- A new kind of record needs its word under `entity` in `messages/en.json` and `messages/ar.json`. A unit test says which
  one is missing.
- The number beside "Done this week" still counts the tasks left to log, as decided before (FIX-29).
- The rows the system writes for itself ("Registry synced") still show technical values. They are not about anybody's work.
- The bell's own lines are not part of this change.

## How it is proven

`tests/unit/shell/activity-reads-in-plain-words.test.tsx` with 6 deliberate breaks, and TSK-10 on the database with 1.
Looked at in a browser as Admin and Member: English on a computer, Activity also in Arabic on a phone.
