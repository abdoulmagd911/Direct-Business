# Landing 81 — Every number is the rows you see

**Decisions:** V720 to V724 · **Builder:** P · **Date:** 23 Dec 2026 · **On top of:** Landing 77

## Why

Someone who walked the live site reported that counts contradict each other across tabs. Every number on Tasks,
Achievements, Clients, Suppliers, Finance and the bell was compared with the rows a person finds when they open it.

## What was wrong, and is fixed

| Where | What it said | What it says now |
|---|---|---|
| Bell: badge, tabs, day headings | every notice; four comments on one record read 4 beside one item | the items listed (V720) |
| Bell, past a hundred notices | a number higher than the list, unexplained | "N older unread notices are not listed" |
| Tasks: Show done | counted cancelled tasks as done: "2 done", then "Show done (3)" | "2 done · 1 cancelled", "Show done and cancelled (3)" (V722) |
| Tasks: count line under a filter | "My work" beside the filtered number | "My work, filtered" |
| Tasks: Team load | "N open tasks", without those the person helps on | "Responsible for N open tasks" |
| Clients and Suppliers: the side tab | the filtered number, though it opens the whole side | no number while a filter is on (V723) |
| Clients on a phone | the Stale card's number under "Needs attention" | "Stale" |
| Finance: Needs attention, Not yet invoiced | whole months, whatever days were chosen | the days chosen (V721) |
| Finance: rows with no partner | left out a row that matches two partners | counts it |
| Finance: "Is it counted?" Excluded | also unpaid imported rows the Ledger does not list as excluded | the Ledger's own rows |
| Finance: the Ledger's line | every unpaid import, not the rows below it | "Not yet counted (N)", the rows below it |
| Finance: "Not counted (N)" | one name for excluded rows and for all that is not counted | "Excluded (N)" |
| A partner's Finance tab | the same waiting row in two numbers | the list's number, and beside it only what it leaves out |
| Tasks: quick add on an internal project | refused | added, as internal work (V724) |

## Every number, and what it counts

| Number | Counts |
|---|---|
| **Tasks** · the open tab | open tasks of the whole tab; none with a filter on, past 200 tasks, or on Past work |
| Tasks · count line | the rows of the tab after the filters: open, due today, overdue, done, cancelled |
| Tasks · group and column badges | the rows in that group or column |
| Tasks · "Showing first N of total" | the rows read, of all that match |
| Tasks · Calendar, No due day | open tasks with no day |
| Tasks · Team load | tasks the person is Responsible for (not those they help on); action items; partners on the client side; prospects on both sides |
| A task · checklist | items open, of all items |
| My day · the banner | the same count as the Tasks tab, from the same function |
| **Achievements** · heading | every achievement that matches the filters; the list says so when it stops at 200 |
| An achievement · evidence | files and references together, in the heading and on the tab |
| **Clients, Suppliers** · heading | partners that match the search and filters; "Showing N of total" past 500 |
| Clients, Suppliers · cards and phone chips | the rows each would leave, with the search and other filters on and the cards' own choice off |
| Clients, Suppliers · side tab | the whole side; the other side has no number until it is opened |
| A partner · tabs | History: notes and changes; Discussion: comments; Codes: discount codes; Files: files |
| A partner · Finance | Rows: counted rows shown; Not yet counted and Excluded: the rows listed under each |
| **Finance** · Not yet invoiced | Ready and Pending invoices of the chosen days |
| Finance · Needs attention | invoice checks failing; counted rows with no partner; late changes in closed months |
| Finance · Checks tab, gaps | differences between Finance's own figures: another question than the invoice checks |
| Finance · Checks tab, held rows | every row with an open question, counted or not |
| Finance · Is it counted? | per month: counted, not counted, and of those excluded, not fully paid or cancelled, promo pool |
| Finance · Ledger | Counted rows, whatever deal type is chosen; Excluded and Not yet counted: the rows listed |
| **Bell** · badge, tabs, day headings | unread items; the comments of one record on one day are one item |
| **Menu** | no number anywhere except the bell |

By role: the numbers are read under the same access as the rows, so each person's numbers are of their own rows. Checked
as an admin, a manager and a member.

## Shared files touched

`messages/en.json` and `ar.json`, `DECISIONS.md` (end), `START-HERE.md`, `src/ui/shell/` (AppShell, NotificationsPanel,
bell-words), `src/core/notify/`. Tasks, Partners and Finance screens: words and counts only. One migration,
`20261224080000`: four functions replaced, no table, no new grant. No new button, menu entry or dependency.

## Verification

Local, 23 Dec 2026: types, lint, format and the checks — clean. Unit tests: 276 files, 2,147 tests, all passing.
Database tests: 415 of 415 (CNT-81 and TSK-09 new). Browser: 11 new tests (Tasks, the partner lists with Achievements,
and the bell, each as an admin, a manager and a member; Finance as all three; quick add on a phone), and the related
Tasks, Partners, Finance, bell, Pipeline, Projects, role, menu and Arabic ones, all passing. Deliberate breaks proved
red: 11 new unit, 4 new in the database, 1 new in the browser, and the 7 older ones whose words or function changed.

The new words changed what six older test files read; each still checks the same rule, with the new word.

**Not checked:** the full browser run is GitHub's, once a pull request is asked for. The live site was not opened: the
report was checked on the code with made-up data. The Arabic words are a draft.

## Live check

After the merge, as the TEST users: the bell's badge against its items; Clients with and without a search; Finance on one
day against its month; a TEST task put on an internal TEST project by quick add, then taken away.
