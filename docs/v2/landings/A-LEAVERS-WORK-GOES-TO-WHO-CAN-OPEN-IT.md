# A leaver's work goes to who can open it

31 Dec 2026 · branch `v2/c-a-leavers-work-goes-to-who-can-open-it`, on top of `v2/c-plain-words-in-activity` · decision V886.

| Before                                                                                     | Now                                                             |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Mark as left and Switch off gave open work to anybody, also with no access to Tasks        | Refused in words that name the kind of work, and nothing moves  |
| The same gap for projects, partners, Pipeline cards and KPIs; only the draft reports asked | Every kind asks what its own page asks                          |
| The window offered everybody                                                               | Only people who can take all of it; when nobody can, it says so |
| A refused Switch off closed the window, and the reason was lost                            | The window stays, as Mark as left does (V873)                   |

Menus: none added. Buttons: none added.

## Good to know

- One migration, `20261225223100`: a new function `core.hand_over_gap` that nobody can call from outside, and
  `core.hand_over` and `core.person_open_work` with the same signatures. No new table, setting or grant.
- `person_open_work` also answers `receivers`. Until the database is updated the window offers everybody, as before.
- A task's partner is asked for too (and a repeating task's, when nobody is Responsible for that partner), as Hand over on a task does.
- A leaver who holds something nobody else can open: give that part away first, or give somebody access.
- A module that is switched off asks nothing. Before, a draft report kept its person from leaving while Reports was off.

## How it is proven

LEAVE-07 on the database with 12 deliberate breaks, and `tests/unit/org/hand-over-people.test.ts` with 1.
