# Landing 82 — Live polish

**Decisions:** V730 to V733 (V734 not used) · **Builder:** P · **Date:** 23 Dec 2026 · **On top of:** Landings 75 to 81 put together

## Why

The master looked at the live site as a person who is not an admin and brought four things back.

## 1 · Whose figure it is (V730)

Reports said 1 achievement and the Vision board 44. Both were right; neither said whose.

| Figure                                        | Counts                                                     | Says now                                                          |
| --------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------- |
| Reports, the summary and its CSV              | the achievements the reader may open, in the period chosen | Mine / My team / My department / My departments / All departments |
| Achievements, the list                        | the same, under its filters                                | the same word; Mine with the Mine filter on                       |
| Vision board, Latest achievements             | the reader's own, this year                                | "Mine · N this year"                                              |
| Vision board, This year                       | the whole department's, this year                          | "My department", "Achievements this year"                         |
| Vision board, KPI pace                        | the department's                                           | "My department"                                                   |
| Overview, Achievements                        | Team: as the list; Me: one's own                           | the word beside the number                                        |
| A numbered report, on screen and in its files | the report's whole department, in its period               | "Department N"                                                    |

The Vision board's tiles also stopped breaking "Achievements" inside the word at 1280 px.

Looked at and left: the Overview's other blocks already say Team or Me, Responsible for, or Department.

## 2 · A closed sub-page (V731)

Named, with a button back: Appraisal set-up, one appraisal, a named person's appraisal, a named person's career view, one
achievement, logging an achievement. Settings, Finance, Partners, Activity, Projects, Tasks and Reports were looked at and
already name the right thing.

## 3 · One header for Appraisal (V732)

Evidence and Scoring draw one component, `AppraisalHeader`: whose, "Appraisal" once, the cycle and its dates, the cycle switch.

## 4 · A record's own History (V733)

Lines open their record, names instead of dashes, plain names for the technical kinds of record. A record's History has no
What filter; those names are one shared list, so Activity's What filter, the History, the bell and Recently deleted all
read the same. An organisation's History still holds its own changes and notes only; its contacts, sides and codes are in
Activity.

## Shared files touched

`messages/en.json` and `ar.json`, `DECISIONS.md` (end), `START-HERE.md`, `src/ui/DataState.tsx` (a new optional way back),
`src/ui/record/history.ts`. Two migrations, `20261224160000` and `20261224160100`: one new function, two replaced, no table.
No new menu entry and no new dependency.

## Verification

Local, 23 Dec 2026: types, lint, format and the checks — clean. Unit tests: 299 files, 2,363 tests, all passing. Database tests: 441 of
441 (ACH-16 and HIST-05 new). Browser: 5 new tests, wide and at 375 px, one of them in Arabic, and the related ones
(Appraisal, Vision board, Overview, reports, achievements, Activity, access, career view, Pipeline and Projects), all passing. Deliberate breaks proved red: 4 unit, 4 in the database, 9 in the browser, and the 2 older ones that
touch the same code. Every file-based break was planted in memory before the push: none missing.

Three older tests read "You do not have access to Appraisal"; each still checks the same refusal, with the new words.

**Not checked:** the full browser run is GitHub's, once a pull request is asked for. The live site was not opened. The
Arabic words are a draft.

## Live check

After the merge, as a TEST member: Reports and the Vision board each say whose their achievements are; `/appraisal/setup`
names the set-up and leads back; the two Appraisal tabs have one header; a TEST task's History names its changed type.
