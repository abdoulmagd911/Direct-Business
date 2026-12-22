# Landing 62e — Department KPIs, by clicks: a plan for any year, quarter and year targets, hide and remove

22 Dec 2026 · base Landing 62d (`06fd2de0`) · target `v2/main` · branch `v2/c-landing-62e-department-kpis` · by pull
request.

Ordered by the owner on 22 Dec 2026: "(3) Department KPIs: KPI definitions and targets editable on screen by an admin;
the 2026 plan filled and active with a Responsible for each KPI; a 2027 plan in draft. TEST figures." — and, the same
day: "Department KPIs run per calendar year, January to December, with a target per quarter and for the year … we hold
data from 2024 onward, and 2027 starts in days with a new agenda and new KPIs. So an admin must be able to open a new
year's plan (copy and edit, or blank), add, edit, remove and hide KPIs … all by clicks." It follows V670 (new, this
landing), V664, V449. The look follows design boards 19 to 21 (Session 2 canvas); the boards change no rule.

## What the review found

Landing 60 gave a plan a status and each KPI a Responsible, and a target could already be typed for one month at a
time. Five things the owner's order asks for could not be done by clicks.

1. A target could only be typed month by month: a quarter or a year meant three or twelve forms.
2. A new year's plan always copied the nearest plan's categories — never its targets or Responsibles, never another
   plan, and never blank.
3. A KPI could not be hidden; removing one meant deleting its month targets one at a time.
4. The plans list did not say which plan was a draft or how many KPIs it had.
5. Two figures were fixed in the code: the pace bands (90 / 70) and the limit of three KPIs a person.

## What changes

1. **The plan screen has a new first section, "KPIs for <year>, by quarter"**: each KPI on one row with Q1, Q2, Q3, Q4
   and Year (count, and deal value in SAR where the category carries one), who is Responsible and how many KPIs they
   hold ("2 of 3"), and three buttons — set the targets, hide or show, remove.
2. **Add a KPI** picks a category that has no target yet and takes its targets in the same form: for each quarter, or
   for the whole year. The form reads the KPI back when edited, refuses a word in a number box and an empty form in
   words, and sends only what changed.
3. **Hide** keeps the KPI, marked Hidden, and leaves it out of KPI pace; **Show** brings it back. **Remove** asks for a
   reason and says what stays.
4. **Open a plan** now asks what the plan starts from: a copy of the department's nearest plan (offered first), a copy
   of any other plan, the starting categories (a department with no plan), or blank — with two ticks on a copy, "Copy
   the targets too, month for month" and "Copy who is Responsible too", and an optional name.
5. **The plans list** shows each plan's status and its number of KPIs.
6. **Settings → Targets** has two new settings: the KPI pace bands and the number of KPIs one person may be Responsible
   for in a year.
7. The month-by-month targets, the Responsible pickers and the categories below stay as they were: a single month is
   still corrected there, and every earlier test of them passes untouched.

**Not built here, and proposed as the next landing (62f):** a KPI whose actual is typed, not counted from achievements
(the boards show "Unit: Number / SAR / %", "Direction: Lower is better" and a target "per month or quarter"). Today a
KPI's actual is always the number, or the deal value, of approved achievements in its category. A typed KPI is a new
kind of record and needs the owner's yes. Nothing real is seeded: the 2026 and 2027 TEST plans are entered by hand on
the live site in the live check.

## Decisions taken

- V670 (above).
- The month row stays the single place a target is kept, so KPI pace and every existing screen keep working with no
  second set of figures to keep in step.
- Hidden is a mark on the plan's category, not a status of each target: one click, one log line, nothing lost.

## Verification

Local, 22 Dec 2026 (GitHub was still disconnected from the session): types, lint, format, the checks, generated types,
registry — clean. Unit tests: 270 files, 2,105 tests, all passing. Database tests: 406 of 406 (PCE-05 new). Deliberate
breaks, each proved red: nine SQL, fifteen unit, four browser. The browser spec `landing-62e-department-kpis` keeps a
department's KPIs by clicks as a made-up admin — quarters, the whole year, a Responsible, hide and show against KPI
pace, next year copied with its targets, last year blank, a KPI removed with a reason — at desktop and at 375 px.

The full browser run: 597 passed, 1 failed, 10 skipped, 38 not run (the usual two groups that only run on main). The
one failure is not this landing's: `screens-p3-7` "axe · the bell panel" measures colour contrast while the panel is
still fading in. It is fixed on a branch of its own, `v2/c-test-bell-axe-waits-for-the-fade` (the test now waits for
the fade to finish; the check is unchanged; 16 of 16 runs pass).

Two faults were found by the checks and fixed before the commit. (1) The database suite (SEC-02) caught the two new
setting readers answering a sign-in with no person behind it; they now answer a person or the database's own work, and
nothing to anyone else. (2) The browser test went red at the wrong line for one deliberate break (it read a quarter
before the screen had been read again); it now waits for the year's figure first, and the break is caught where it
should be. Landing 62d's fault on Settings → Targets, found in the same round, is fixed in 62d: the plans list stays
first on that page, and this landing's two settings are drawn under it.

## Live check

Recorded in the pull request after the merge: on https://www.directksab2b.com as the TEST users, a 2026 plan filled
and active with a Responsible for each KPI, a 2027 plan in draft copied from it, TEST figures only; every button
pressed at desktop and at phone width, with the count checked out of the total.
