# Landing 74 — The Vision board

23 Dec 2026 · target `v2/main` · branch `v2/l-vision-career` · by pull request · decision V672. The branch stands on
Landing 65, so its pull request also shows Landing 65's commits until that one is merged.

Ordered by the owner on 22 Dec 2026 (step 5 of the order) and by the brief of 23 Dec for lane V. It follows V526 and
V527 (the board is read only, under Reports), design boards 22 to 24, and V672 (new, this landing).

## What it is

**Reports → Vision board**: one page that answers "how am I doing, and how is my department doing" from what is already
recorded. Nothing is typed here and nothing is stored here.

- **Three columns to start with**: *Personal* (my appraisal's items that have a target, with my own figure and its
  percentage, and how much of my evidence counts), *My work* (my tasks as three figures, my latest achievements) and
  *Department* (the KPIs of my department in pace this month, and the department's year).
- Each column has one link to the page behind it: my appraisal, Tasks, KPI pace.
- On a phone one column shows at a time, chosen by its name at the top.
- The month is always the current one in Riyadh. Earlier months and years are read in KPI pace.

## What an admin changes by clicks

Settings → Targets → *Vision board: its columns and blocks*, or "Change what shows" on the board itself. One list: each
row is a column or a block, with its name in English and Arabic, how many lines its list holds at most, and a switch
for whether it shows. Rows are added, renamed, moved, hidden and removed. Hiding a column hides its blocks. A
department may keep its own board. Who opens the page is a level like any page's (None or View), set per role and per
person; to start with every role has View.

**One limit:** the list offers ten kinds of row, the ones that have something to read. A block of a new kind — finance
figures, say — is a new read and needs a landing.

## What a person never sees here

- Their manager's figures on their appraisal: only the column they filled in themselves is read, at every step.
- A block of a page they may not open: it says so in one line, and the database sends no figure for it.
- Another department's tasks or KPIs.

## Two shared screens that changed a little

- **Settings, a setting that is a list of rows** (`SchemaEditor.tsx`, `words.ts`): a new row now starts with its switch
  on and its first choice made; before, both were empty and the row could not be saved until each was touched. The boxes of a row read what it is, its names, then the rest (the database keeps no order), and a choice takes the full width, so its words no longer spill out of the box. A list of
  named rows reads as its names, a hidden one marked, in place of every box of every row in one line.
- **Reports** (`ReportSummary.tsx`): one more button, "Vision board", for those who may open it.

## Menu and button counts

No role gets a new menu entry: the board sits under Reports. A person who has the board and not Reports gets it as its
own entry. Reports has one more button (3 → 4). The board has three links, and "Change what shows" for an admin.

## Database

`20261224010000_perf_vision_board.sql` (two functions that only read, and the door `api.vision_board()`) and
`20261224010100_core_registry_sync.sql` (generated: the page, its levels and the setting). No table, no change to an
existing function.

Shared files touched: `registry.json`, `grants.expected` (+2 lines), `messages/en.json` and `ar.json`,
`database.types.ts` (+1 line), `src/core/registry/index.ts`, `src/ui/shell/nav.ts`, the end of `DECISIONS.md`.

## Tests

- Database: `supabase/tests/perf/VBD-01`, with six sabotages (`the-vision-board-*`), each proved red.
- Unit: `tests/unit/vision/landing-74-…` (9 tests), with six sabotages (`l74-*`), each proved red.
- Browser: `tests/e2e/landing-74-vision-board.spec.ts` (desktop, 375 px, the admin's clicks, a person refused) and its
  Arabic twin, with two sabotages in `tests/sabotage/landing-74-e2e.mjs`, each proved red.

## What is left open

1. The Arabic words are a draft, to be read by a person.
2. A department with no plan for the year says "No plan"; from 1 January that is every department until its 2027 plan is
   opened in Settings → Targets.
