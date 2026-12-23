# Landing 75 — The Career view

23 Dec 2026 · target `v2/main` · branch `v2/l-landing-75-career` · by pull request · decision V673. The branch stands on
Landing 74 (and so on Landing 65); its pull request also shows their commits until they are merged.

Ordered by the owner on 22 Dec 2026 (step 5 of the order) and by the brief of 23 Dec for lane V. It follows V96 (who
reads a person's appraisal), V667 (its steps and its score), V625 (which achievement feeds which item), design boards 25 and 26, and V673 (new,
this landing).

## What it is

**Achievements → Career view**: one person's appraisal cycles side by side. Nothing is typed here and nothing is stored.

- **Cycles**, the newest first: result, grade, how many achievements count, and a link to them.
- **Corporate KPIs**, one cycle at a time: target, actual and score of the items filled by the corporate figures. The
  board says "Company KPIs"; "company" is not a word for our screens, and Appraisal already says "corporate figure".
- **Strength points**: the person's own items that scored 80 % or more in their newest cycle with a result, the highest
  first, each with the figure behind it and, where there is one, the newest counted achievement that feeds it.

On a phone it is one column.

## Who sees it

The person, their direct manager today, and an admin. Nobody else, at any level: anyone else is refused without being
told whether the person exists. A manager further up is refused too. A manager who opens it chooses among their direct
reports; an admin among everyone. It also needs a level on Appraisal. Admin, head, manager and member start with it;
viewer starts without.

**A result shows only when it is whole and this reader may see it.** A locked cycle shows what was locked. Before that,
the person reads their manager's figures from calibration on, as on the appraisal itself; until then the cycle names its
step and shows no figure. The person's own scoring is never shown as a result.

## What an admin changes by clicks

Settings → Targets, or "Change what shows" on the view:

- *Career view: its blocks* — names in English and Arabic, order, lines at most, shown or not; for all or one department.
- *Career view: a strength point starts at, %* — 80 to start with.

**One limit:** three kinds of block, the ones that have something to read. A new kind is a new read and needs a landing.

## Menu and button counts

No new menu entry for a role that has Achievements. The Achievements page has one more button, "Career view" (1 → 2 for
those who may log one).

## Database

`20261224020000_perf_career_view.sql` (two functions that only read, and the door `api.career_view()`) and
`20261224020100_core_registry_sync.sql` (generated: the page, its levels, two settings). No table, no change to an
existing function.

Shared files touched: `registry.json`, `grants.expected` (+2 lines), `messages/en.json` and `ar.json`,
`database.types.ts` (+1 line), `src/core/registry/index.ts`, `src/ui/shell/nav.ts`, the end of `DECISIONS.md`, and
`AchievementList.tsx` (one button). One word of Landing 74 changed: a settings row's switch reads "Visible", not "On the
board", since two pages now share it.

## Tests

- Database: `supabase/tests/perf/CRV-01`, with eight sabotages (`the-career-view-*`), each proved red.
- Unit: `tests/unit/career/landing-75-…` (7 tests), with five sabotages (`l75-*`), each proved red.
- Browser: `tests/e2e/landing-75-career-view.spec.ts` (desktop, 375 px, the manager, a colleague refused, the admin's
  clicks) and its Arabic twin, with two sabotages in `tests/sabotage/landing-75-e2e.mjs`.

## What is left open

1. The Arabic words are a draft, to be read by a person.
2. The boards give a strength a name of its own ("Wins new Partners"). Here it goes by the appraisal item's name, since a
   strength is read and never typed.
3. Company figures belong to each cycle's own template, so a cycle whose template has no company item says so.
