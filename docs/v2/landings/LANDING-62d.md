# Landing 62d — The appraisal's set-up, by clicks: cycles, templates, grade bands, points tables, starting values

22 Dec 2026 · base Landing 62c (`6815aaf2`) · target `v2/main` · branch `v2/c-landing-62d-appraisal-setup` · by pull
request.

Ordered by the owner on 22 Dec 2026: "Landing 62d: the template. Make the section weights a setting" — and, the same
day: "nothing is hard-coded. Every number, weight, band, list, label, period and control must be editable, addable,
removable and hideable by clicks, on phone and web, by an admin, with no code change … the appraisal section weights are
a setting whose starting value is 70/25/5 (V3) … the tool's grade bands … pass mark 70 and item cap 120% (V42), all
editable. The set-up screens must read back and edit grade bands, points tables, templates and cycles, including
removing and moving a template item." It follows V669 (new, this landing), V668, V667, V666.

## What the review found

After Landing 62c an appraisal could be run on the screens, but nothing could be set up on them: a template, its items,
the grade bands, the points tables and a cycle could only be made by calling the database by hand, and three figures
were fixed in the code.

1. The pass mark of a new cycle (70) and the cap of a new item (110 %, where the owner's rule V42 says 120 %) were
   column defaults: no click could change them.
2. With no grade band saved, no score had a grade at all.
3. A template item could be added and edited, but not moved, hidden or removed; a template could not be copied or
   removed; a cycle could be opened but never edited, corrected, or removed when opened by mistake.
4. The settings editor drew a setting that is a list of rows as lines of text, so such a setting could not be edited.

## What changes

1. **Appraisal has a third view, Set-up**, for admins only, with five parts — each works at a phone's width.
2. **Cycles**: open a cycle for any appraisal year from a template (the dates start at 1 April to 31 March of the first
   year not covered yet and can be changed); edit its name, dates, pass mark and whether it takes new appraisals; while
   nobody is started, take the template again or remove it; afterwards correct an item's words, weight, target and cap
   until an appraisal of the cycle is locked; enter the corporate figures.
3. **Templates**: add (blank, or with the starting sections), copy, rename, remove; add, edit, move up and down, move
   under another parent, hide, show and remove a section, group or item. A hidden one is left out of a cycle.
4. **Grade bands**: edited as rows, saved together, refused in words while they do not hold together.
5. **Points tables**: added, edited, removed; one in use is kept.
6. **Starting values** are four settings, read back here and changed in Settings → Targets: pass mark 70, cap 120 %,
   sections 70 / 25 / 5, and the eight starting grade bands, which are in force until an admin saves their own.
7. **Settings** draws a list of rows as rows, added, removed and moved by clicks.
8. The Scoring view's section-weights strip has an **Edit** link to Set-up for an admin, and "No appraisal cycle has
   been opened yet" comes with **Open a cycle**.

**Not built here:** tying an appraisal item to an achievement category (so an item can count evidence by itself) waits
for the owner's decision recorded in Landing 62c. No template, cycle or figure is written by this landing: the made-up
TEST template is entered by hand on the live site in the live check, and the real 2025 template waits for the owner's
word.

## Decisions taken

- V669 (above).
- The starting values live with every other setting (Settings → Targets), not in a second editor: one place where a
  setting is changed, with its reason and its log.
- Weights are shares of their siblings, so the screen shows what the sections add up to rather than refusing a total
  that is not 100.

## Verification

Local, 22 Dec 2026 (GitHub was disconnected from the session while this was built): types, lint, format, the checks,
generated types, registry — clean; unit tests; database tests (APR-04 new; APR-03's cap expectation follows the new
starting cap); thirteen SQL sabotages, twenty-one unit sabotages and four browser sabotages each proved red; the
browser spec `landing-62d-appraisal-setup` builds a whole set-up by clicks as a made-up admin, at desktop and at 375 px,
and shows a manager refused.

The full browser run (645 tests) found one real fault of this landing, fixed before the push: Settings → Targets drew
the plans list only while the group had no setting of its own, so the four new starting-value settings pushed the plans
off the page (three tests of `settings-targets-and-go-live` went red). The plans are now always first on that page and
the settings are drawn under them; the three tests pass again, and this landing's own spec now checks the plans are
there. One more test failed in that run and is not this landing's: `screens-p3-7` "axe · the bell panel" measures
colour contrast while the panel is still fading in — in five repeat runs it passed four times and failed once, on code
this landing does not touch. It is left as it is and reported.

## Live check

Recorded in the pull request after the merge: a made-up TEST template entered by hand on
https://www.directksab2b.com, one whole appraisal cycle run end to end as the TEST users, desktop and phone width.
