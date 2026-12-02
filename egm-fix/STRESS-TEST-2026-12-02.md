# Commercial Workspace — criticism and stress test, 2 Dec 2026 (06:30–08:30 Riyadh)

Builder's side (Claude Code). Rocky is testing from his side at the same time. Everything here is read-only. No real
record was changed, and no sign-in setting was touched. No names or amounts appear here: counts only.

## How it was tested

- **Live database** (`kimadjvaxgiqzjaukuqg`): plain read-only queries.
  - Early on, one temporary helper existed for a single connection and was gone when it closed. It tried to run the
    app's read functions as the TEST Head and was refused every time (that person isn't signed in on a device), so it
    read nothing through the app and changed nothing. Stopped on the owner's word.
- **Live site** (`direct-commercial.vercel.app`): the network now allows it.
  - All 38 pages and all 13 server endpoints were called signed out.
  - The sign-in page was driven in a headless browser on a phone screen, in English and Arabic.
  - Nothing was tested behind sign-in: this session has no login. Rocky covers that side with the Admin login.

## The criticism

1. **The chain stops at achievements.**
   - The appraisal is a blank "Being built" page with no data behind it (paused by V632).
   - There are no personal categories (36 of 36 are department-wide), so nothing is set to feed an appraisal.
2. **KPI plans can't be switched on.**
   - All 5 plans are "draft", and no screen or function activates or closes one.
   - KPI pace ignores the status, so drafts count exactly like approved plans.
3. **"Responsible" is never set.** There are 0 rows and no screen to set one (Landing 54 says so). Every KPI reads
   "Not set".
4. **Wording instead of features (my own).**
   - Landing 59 explains that finishing a task logs no achievement. On live, 28 of 48 done tasks have none.
   - The "Routine or Achievement?" question (V625) was never built.
5. **Tested only against made-up data (my own).** My landings are tested on a local stand-in and never watched on
   live.
6. **Live checks as Admin only (the shared setup).**
   - Only TEST Head and one TEST Member have a login. TEST Admin, Manager, the second Member and Viewer have none.
   - TEST Member has two logins linked.
   - So the Member and Viewer checks were impossible from the start.
7. **Fixes in the database instead of on a screen.** The DPIN corrections of 25 Nov were made directly in the database
   because no screen withdraws a DPIN.
8. **The real team isn't using it yet.** 12 real staff can sign in; 2 own any task or achievement. Everything else is
   TEST.
9. **A one-way link.** An idea can become a task, but the task never shows which idea it came from.

## Findings

| # | Area | What was found (live) | What it should be |
|---|---|---|---|
| S1 | Tasks | 76 of 101 open tasks are overdue; 16 open tasks have no due date | Today not mostly red |
| S2 | Tasks | 3 done or cancelled tasks have no closed date; 1 cancelled task has no reason | A closed date and a reason on each |
| S3 | Departments | Commercial has no head; a leftover "test_department_8_nov" is live with 2 plans | Head set; test departments cleared |
| S4 | KPI plans | 5 of 5 are draft; none active | One active plan per department per year |
| S5 | KPIs | 7 categories have targets but no Responsible | A Responsible on each |
| S6 | Appraisal | No personal categories; nothing reads the appraisal section; `/appraisal` is a placeholder | Built only on the owner's word (V632) |
| S7 | Achievements | The visibility rule is correct for every role (admin and head see all 59, members their own and their team's, viewer 6); total grew 57 → 59 during the test | The 26 Nov "I see none" lies elsewhere: a filter or a failed load; Landing 59 now names active filters |
| S8 | Logins | Listed in criticism 6 | One login per TEST role |
| S9 | Pipeline | 0 opportunities on live | TEST opportunities, or Pipeline counted as untested |
| S10 | Tasks | 3 escalated tasks still open | Answered, or shown to the manager |
| S11 | Finance imports | Import batches and held rows keep no change history | History on imports too |
| S12 | Notifications | 919 notifications for about 20 people | Check for noise before real staff |
| S14 | Access (KPI settings) | Only the admin role has a level on the KPI and target settings page; head and manager have none | The department head can set their own department's KPIs. Settle this before Landing 60 |
| S15 | Access | Members have no access to Overview or Activity. Consistent across roles and probably on purpose; listed so the owner can confirm | Owner confirms |
| S13 | Sign-in page | The language button appears twice (one hidden); the empty-field message is the browser's own | Cosmetic |

**Passed:**
- All 38 pages send a signed-out visitor to sign-in, each in under half a second.
- All 13 server endpoints refuse with 401, and every admin endpoint goes through the admin gate.
- Security headers are complete.
- The sign-in page has no errors in either language, nothing spills sideways on a phone, and Arabic turns properly
  right-to-left.
- No orphaned invoice lines or files, no future-dated achievements or closed dates.
- Every achievement has a category, its plan's year and its plan's department match, and no targets sit on inactive
  categories.

**Finance (live, read-only), all passed:**
- Every live DPIN equals the invoice total minus its counted cost. Counted cost is expenses "approved" or "issued", the
  app's own rule. An earlier count that left out "issued" flagged 2 TEST invoices (9000000130, 9000000160); under the
  app's rule both match.
- No duplicate invoice references, no invoice without a status, no negative totals.
- No paid date in the future or before the invoice was made; no receipt dated before its invoice.
- No receipts above the invoice total, and no receipts or DPINs on deleted invoices.
- No invoice whose cost is above its total.

## Proposed fixes (one landing at a time)

- **60 — KPI plans work:** activate and close a plan, a Responsible screen, and pace counting only the active plan.
  Fixes S4, S5.
- **61 — "Routine or Achievement?" on closing a task (V625), and the idea shown on the task.** Needs the owner's yes:
  it touches the auto-logging question held back on 27 Nov.
- **62 — Appraisal, first version.** Needs the owner's word to lift V632.

S1, S2, S3 and S8 are data and login fixes on live. They are for the holder of the live admin login, on the owner's
word.

## Arabization — first notes (draft, for the owner and Rocky)

- «عيّن كلمة مرورك» → «أنشئ كلمة المرور».
- «مساحة العمل» is a calque of "workspace"; «منصّة العمل» is the owner's choice to make.
- «البريد الإلكتروني للعمل» → «بريد العمل».
