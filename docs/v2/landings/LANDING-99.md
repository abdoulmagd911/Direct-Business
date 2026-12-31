# Landing 99 — an on/off switch for every module

24 Dec 2026 · branch `v2/c-module-switches`, from `v2/c-menu-nine-entries` (c417ecb1) · tracker row 32 · V847 to V849,
carrying out V513 and V515 · database files 20261225204000 and 20261225204100 (the registry).

## What changes on screen

- **Settings › Modules** (admins): eleven switches. Off asks for a reason; on is one press; both have Undo.
- A module that is off leaves the menu, the +, the buttons on other pages, search, the bell, My day and the Overview, for
  everyone. Its addresses say it is switched off and that nothing was deleted.
- Nothing changes while every switch is on, which is how it starts.

## The simplicity gate (V633)

1. Adds: one screen, a row in the Settings list, for admins only. No menu entry and no button anywhere else.
2. An existing pattern serves: the Settings group, the switch, the reason dialog, the no-access card.
3. Each switch is a 44 px tap on a phone.
4. Menu per role, everything on: unchanged (admin 9, head and manager 8, member and viewer 7). With any set of modules off
   it is never more than nine.

## Notes for whoever joins it

- `core.module_switch` is in `scripts/ops/reset-scope.json` as setup that the reset keeps.
- The migration rewrites 27 existing functions, each from the statement the database held with only this feature's lines
  added. **A later migration that rewrites one of them must keep those lines** (`core.table_off`, `core.page_off`). Known:
  `v2/c-figures-follow-their-page` (20261225205930) rewrites `authz.can_see_as` and `authz.can_see_among`. Whoever joins the
  second of the two adds a file after both that holds both rules, and makes the registry sync again. MOD-01 turns red
  if that is forgotten.

Tests: `MOD-01` (SQL: every module for an admin, a head and a member; records, bell, search, jobs, Undo),
`a-module-that-is-off-says-so-at-every-address` (unit), `landing-99-modules.alone.spec.ts` (PC and phone, English and
Arabic). Sabotages: `landing-99-modules.mjs` (3) and five in SQL.
