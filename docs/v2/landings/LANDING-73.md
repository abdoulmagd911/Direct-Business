# Landing 73 — phone and right-to-left

23 Dec 2026 · base `v2/j-landing-72-sign-in` (Landing 72, on Landing 71, on `04055fa`) · target `v2/main` · branch
`v2/j-landing-73-phone-rtl` · by pull request, after Landing 72.

From the fix plan of 2 Dec (`egm-fix/FIX-PLAN-2026-12-02.md`, "The November review … 42 findings routed"): the review's
R41 and R42. It follows V630 and V643 (the phone), V122 (Arabic) and §2.5 (logical direction); **no new decision**:
nothing in the app's behaviour changes.

The review's own text is not in the repository: each finding was read from the one line the plan gives it, then
looked for on today's code. **Both findings were found already fixed. This landing changes no screen and no
database; it adds the tests that were missing**, so the fixes cannot quietly come undone.

## What each finding was on today's code, and what changes

| Finding | On Landing 72's head (the screens are `v2/main`'s) | What changes |
| --- | --- | --- |
| **R41** The Devices table, a ListEditor toggle row and the Codes rows may overflow at 375 px (the review's own word: a guess) | **Already fixed, all three — by the code; not seen in a browser here.** | |
| · the Devices table (My profile) | On a phone the two date columns step aside and "Last seen …" goes under the device's name, so the name, the date and Sign out stay on one screen (`MyProfile.tsx`). My profile at 375 px, in English and Arabic, is walked by the Landing 31 look tests ("nothing scrolls sideways") — with one device. | A browser test with **three** devices at 375 px, in English and in Arabic: every row, date and Sign out inside the screen. Written, not run here. |
| · a ListEditor toggle row (Settings lists) | The row with "Show archived", Add and Show usage wraps on a phone ("the three did not fit one line and ran past the card's edge" — fixed where the comment says so, `ListEditor.tsx`); on a phone each entry is a card. Walked at 375 px in both languages by `landing-32-sweep.alone.spec.ts`. | Nothing. |
| · the Codes rows (Discount codes) | Every table of the page turns into a stack of labelled rows where it is not wide enough (`CodesScreen.tsx`). Walked at 375 px in both languages by `landing-32-sweep.alone.spec.ts`. | Nothing. |
| **R42** Arrow keys in tabs and the date picker do not flip in Arabic; toasts use a physical bottom-right corner | **Already fixed, all three — and held by no test.** | |
| · tabs | `Tabs.tsx`: the arrows follow the row as drawn — in Arabic the left arrow moves on. | Unit test + browser test. |
| · the date box's calendar | `DatePicker.tsx`: in Arabic the week runs right to left, so the left arrow is the next day. (The month picker has no arrow keys at all: each month is its own button.) | Unit test + browser test. |
| · toasts | `Toast.tsx`: bottom-right in English, bottom-left in Arabic, read in the language's own direction. | Unit test + browser test. |

## What changes, in the owner's words

Nothing on any screen. Three behaviours the app already had in Arabic — the arrow keys in a tab row, the arrow keys
in a date box's calendar, and the corner a toast sits in — and one on a phone — the Devices table — are now held by
tests: if a later change takes one back, the checks go red.

## Decisions taken (please confirm or overrule)

1. **No fix was made, because none could be shown to be needed.** Both findings read as fixed on the code. Nothing
   was "improved" on the way.
2. **Tests only.** The fixes for R42 had no test; a fix with no test is one refactor away from coming back.
3. **No decision number used** (V690 and V691 stay free): no rule changed.

## Needs the owner's decision

- Nothing. **For Rocky, one look on a real phone** is the last word on R41 — the live checks below. If anything does
  run past the edge on the live site at 375 px, it is a new finding with a screenshot, not this one.

## Database

None. No migration, no setting, no registry sync; `registry.json`, `grants.expected`, `database.types.ts`,
`messages/en.json` and `ar.json` are not touched by this landing.

## Tests

- **Unit** — `landing-73-arrows-and-toasts-follow-the-reading-direction` (3 tests, English and Arabic: the tab row's
  arrows, Home and End; the calendar's four arrows; the toasts' corner and direction). Sabotages:
  `tests/sabotage/landing-73.mjs` (5), each putting back what the review described.
- **Browser** — `tests/e2e/landing-73-phone-and-right-to-left.alone.spec.ts` (three tests; alone because it switches
  Arabic on: in Arabic the left arrow in the date box and in the bell's tabs, and a toast at the left; the Devices
  table with three devices at 375 px in English and in Arabic). Sabotages: `tests/sabotage/landing-73-e2e.mjs` (4).

## Simplicity gate (V633)

Nothing added, removed or moved on any screen, for any role, at any width.

## Files

`v2/tests/unit/ui/landing-73-arrows-and-toasts-follow-the-reading-direction.test.tsx`,
`v2/tests/sabotage/landing-73.mjs`, `v2/tests/sabotage/landing-73-e2e.mjs`,
`v2/tests/e2e/landing-73-phone-and-right-to-left.alone.spec.ts`, and this note.

## Verification (the builder's machine — a cloud container, plain Postgres 16, made-up data)

| Check | Result |
| --- | --- |
| Base is Landing 72's head (on Landing 71, on `v2/main` `04055fa`) | yes |
| `pnpm typecheck` · `pnpm lint` · `pnpm format:check` · `pnpm checks` · `pnpm registry:sync --check` | exit 0 · exit 0 · exit 0 · 19 green · agrees |
| Unit tests (`pnpm test`) | 2,051 passed, 0 failed (273 files; Landing 72's 2,048 + 3) |
| SQL suite | nothing of the database changes in this landing: Landing 72's run stands (406 passed, 0 failed, from zero) |
| Sabotage — unit: the 5 new ones | all red as they must be |
| Sabotage — every unit, check and lint sabotage Landings 71 to 73 could have affected since `v2/main` (the runner's own choice, `--changed-since 04055fa`), run on this branch | 396 sabotages, 399 target runs, all red as they must be |
| Every sabotage in the repository still finds the line it breaks | yes (0 no longer apply) |
| Browser tests (3) and their 4 sabotages | **written, not run here** — they need the Supabase stack, in use by the merge rehearsal. GitHub's checks run them. **This is the weakest point of this landing: R41 is about what a phone shows, and no phone-width browser was run here.** |
| The older browser tests that walk these pages at 375 px (`landing-31-look`, `landing-31-look-arabic.alone`, `landing-32-sweep.alone`) | **not run here** — they are green on `v2/main` by GitHub's own checks, and this landing changes no screen. |
| Seen on a screen, at desk or phone width, in English or Arabic | **no**. |

## Live checks, after it is live — for Rocky (TEST users and TEST data only)

1. On a phone (or a 375 px window), as a TEST member signed in on two or three devices: My profile → Devices. Each
   device's name, "Last seen …" and Sign out are whole, and the page does not slide sideways. The same with the
   language set to Arabic.
2. On a phone: Settings → a list with an archived entry (as the admin): "Show archived", Add and Show usage are all
   on screen. Discount codes: every row reads whole.
3. In Arabic, with a keyboard: open the bell, press Tab to the tab row, then the left arrow: the next tab opens (it is
   the one drawn to the left). New task → Due → open the calendar → the left arrow moves to the next day.
4. In Arabic: do anything that says "saved" — the dark message appears at the bottom-left; in English at the
   bottom-right.
