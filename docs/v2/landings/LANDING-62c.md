# Landing 62c — The appraisal's screens: self, manager review, calibration, acknowledge, lock, the HR file

22 Dec 2026 · base Landing 62b (`521407e5`) · target `v2/main` · branch `v2/c-landing-62c-appraisal-screens` · by pull
request.

Ordered by the owner on 22 Dec 2026: "Landing 62c: the appraisal screens under V667: self, manager review,
calibration, acknowledge, lock, the HR export; desktop and phone." — and, the same day: "A person with no manager gets a
plain message. Lock refuses while items are unscored", with the Session 2 design boards 11 to 18 for the look. It follows
V668 (new, this landing), V667, V96 and V515.

## What the review found

Landing 62b put the appraisal's tables, scoring and doors in the database, with no screen: nobody could start, score or
lock an appraisal without calling the database by hand. Building the screens showed three more things:

1. The read of one appraisal did not say how an item is scored, who the people are, or what the reader may do — a screen
   would have had to guess, and offer buttons the database then refuses.
2. An admin who is the person being appraised could not write their own self column: the database named them "admin"
   before "the person".
3. Nothing stopped a locked appraisal from changing through an Undo of an earlier step or score.

## What changes

1. **Appraisal has two views**: Evidence (as before) and **Scoring**.
2. **Scoring** shows, for the chosen cycle: its section weights and pass mark; my own appraisal (step, evaluator,
   scores) with Open; the appraisals I lead — my direct reports', or everyone's for an admin — as one table with each
   person's own score, the manager's, the gap and the grade, with a filter by step and its counts (the calibration view;
   cards at a phone's width); the people **not started** yet, each with **Start**; and **Export locked appraisals to
   HR**, shut until something is locked.
3. **A person with no manager** is listed with the reason in plain words and a **Set manager** link to their record; on
   their own page they read "You have no manager set, so your appraisal cannot be started. Ask an admin to set your
   manager."
4. **One appraisal's page** (`/appraisal/<id>`): the six steps as a track, one plain line saying what happens now and
   who does it, the template one section at a time — each item with its weight, target, the self column and (where
   allowed) the manager column and comment; a number, a rating out of N, or met / not met, by how the item is scored;
   what each score earns of its share ("22.5 of 25"), each section's subtotal, and the totals. One **Save**, then the
   one step button this reader has: open the self step, send to the manager, move to calibration, send back, acknowledge
   (with a comment), lock (with a comment). From calibration on, the result is on top: score, grade against the bands,
   sections side by side, signatures.
5. **The database tells the page what the reader may do** (`can`), and adds a read for the Scoring view
   (`appraisal_home`).
6. **An admin who is the appraised person** now scores their own self column; an admin still cannot write another
   person's.
7. **No acknowledgement and no lock while an item has no manager score**: the database refuses both and the page says how
   many items are missing.
8. **A locked appraisal is frozen**: no change to it, its scores or its targets by any road.
9. **Appraisal shows in the side menu** (it was reachable by address only).

**Not built here:** the set-up screens — grade bands, points tables, templates (add, edit, move, remove, hide an item),
section weights, pass mark, cap, opening and editing a cycle — are Landing 62d; until a cycle is opened, Scoring says
"No appraisal cycle has been opened yet". The boards' per-item evidence count ("14 counted · View them") is not drawn:
no rule ties an appraisal item to an achievement category yet; the page links to the person's Evidence view. **For the
owner to decide:** whether an appraisal item should be tied to an achievement category so that count can show.

## Decisions taken

- V668 (above). No Undo on Start and on Lock; steps and saves keep the app's usual Undo.
- A part-filled column shows "—" in the list and "N items not scored yet" on the page rather than a figure that looks
  like a result.

## Verification

Local, 22 Dec 2026 (GitHub was disconnected from the session while this was built; the checks below ran on the builder's
machine): types, lint, format, the checks, generated types, registry — clean; unit tests; database tests (APR-03 new);
eight SQL sabotages, eleven unit sabotages and three browser sabotages each proved red; the browser spec
`landing-62c-appraisal-screens` runs one appraisal through all six steps on the screens as four made-up people, at
desktop and at 375 px.

## Live check

Recorded in the pull request after the merge: the TEST users on https://www.directksab2b.com, desktop and phone width.
