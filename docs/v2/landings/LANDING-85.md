# Landing 85 — What the stress test of Landings 75 to 83 found

23 Dec 2026 · branch `v2/c-landing-85-stress-test-fixes`, from `v2/c-landings-82-83` · decisions V361 to V365.

Landings 75 to 83 were read and tried by somebody who did not build them. Five faults are put right here. Each was first
made to happen on a database of made-up rows.

| #   | Before                                                                                    | Now                                               |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 1   | "A year before" in a report was a day off next to a leap year                             | It follows the calendar (V361)                    |
| 2   | The CSV and PowerPoint lost the Provisional mark on cost and profit                       | The mark stands over the table (V362)             |
| 3   | Somebody could leave and keep their Pipeline cards                                        | The cards are handed over with the rest (V363)    |
| 4   | Undoing the adding of a board, stage, status or kind of report hid what was already in it | Refused while it is in use (V364)                 |
| 5   | A new deals board could take the letters TND or OPP, so two cards had one number          | Refused, and the message names the letters (V365) |

Menus: none added. Buttons: none added. One new message, in both languages.

The dialog that switches a person off also left recurring templates out of its count, so it could say "nothing to hand
over" and then be refused. It now counts every kind the database counts.

## Good to know

- One migration, no registry sync: `20261224190000`. Landing 84 is built apart; if its migrations are dated later than this
  one, nothing here minds, as each function replaced here is written whole. If Landing 84 replaces `report.sections_now`,
  `core.open_work`, `core.hand_over` or `core.test_users_remove`, the later of the two must hold both changes.
- An issued report is closed for good (V715), so one issued before this for a period in 2024 or 2025 keeps its old figures.
  Bring this in before the first such report is issued.
- People already switched off keep the cards they had. Reassign those from the board.
- A board that already has the letters of another is left as it is; only a new choice is refused.

## Left as it was

- A draft report's Responsible is not handed over (V363 says why).
- The two smaller remarks of the stress test, on speed and on a wording of the rules, are not touched.

## How it is proven

Database: RPT-04, LEAVE-04, PIPE-12, TESTUSERS-08 (10 deliberate breaks, and five older ones pointed at the new lines). Without a browser:
`landing-85-provisional-leaves-with-a-report` (4). Nothing here was opened in a browser before the pull request.
