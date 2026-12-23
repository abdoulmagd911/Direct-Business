# Landing 76 — the Pipeline with its funnel

**Decisions:** V700 to V705 · **Boards:** 27 to 33 · **Builder:** P · **Date:** 23 Dec 2026

## Why

The Pipeline page said "Being built". The database already kept tenders and partnerships, but nobody could see them,
there was no board for ordinary corporate deals, and every stage was fixed in the code.

## What changes

1. **The Pipeline page**: a banner with the board's name, its cards and their value, and the Board list; the views All
   cards, Due this month and Large deals, and any view a person saves; filters for Responsible, Partner, Value and Due
   date, kept in the address.
2. **The funnel**: the cards and the value at each stage, how many went on to the next, the open value, and first to
   won. It follows the filters.
3. **The board**: a column for each stage. A card is dragged with a mouse or moved from its menu; on a phone one stage
   shows at a time and each card has Move to. A step back asks why; Lost asks its reason. Every move has Undo.
4. **A card's form**: its fields, its stage, its tasks (added there), its files and its activity.
5. **Edit board** (admins): the board's name and number letters, its stages, its funnel and its card fields — added,
   renamed, put in order, hidden and removed by clicks. **+ New board** in the Board list starts another.
6. **Settings › Pipeline**: what a member sees (their own cards at the start) and how much a large deal is worth.

## Gate card (V508)

Menu: one entry more, Pipeline, for whoever has access to it (admin, head, manager, and a member given it); a plain
member and a viewer see no change where their access stays None. Buttons on the page: an admin has Edit stages and Add
card; a member Add card only; a viewer none. One main action: Add card.

## Shared files touched

`registry.json`, `grants.expected`, `database.types.ts`, `messages/en.json` and `ar.json` (the Pipeline's own keys),
`DECISIONS.md` (end), `src/ui/shell/nav.ts` (V705), `src/ui/entity-route.ts` (a card's link), `src/ui/SideSheet.tsx`
(new: the form at the side), `src/modules/tasks/screens/board-drag.ts` (a card whose whole face is a button can be
dragged), `src/modules/my-day/screens/PartnerPicker.tsx` (no empty number line). No new dependency.

## Verification

Local, 23 Dec 2026: types, lint, format, the checks, generated types and the registry — clean. Unit tests: 272 files,
2,123 tests, all passing. Database tests: 410 of 410 (PIPE-09, 10 and 11 new). Browser: four new tests (a PC, an
admin's clicks, a member, a phone at 375 px) and one in Arabic, all passing. Deliberate breaks proved red: four in the
database, seven unit; four in the browser run on GitHub.

The browser found three faults that are fixed: a new card was refused by the database (its "no number yet" was left
out), a card could not be dragged by its face, and a rule about how numbers are written.

**Not checked:** the full browser run is GitHub's. One older test, `nav-access` "Finance fills the lists beside the
figures", fails on the local machine; this landing changes nothing in Finance, and GitHub's run decides.
The Arabic words are a draft.

## Live check

After the merge: as the TEST users, a TEST board with a stage added and one hidden, a TEST card added, moved, lost and
brought back, at desktop and at phone width; then the TEST board taken away.
