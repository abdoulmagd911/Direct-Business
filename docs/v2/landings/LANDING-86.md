# Landing 86 — Draft reports go with a leaver, and boards read once

23 Dec 2026 · branch `v2/c-landing-86-reports-and-fast-boards`, from `v2/c-landing-84-more-settings` · decisions V366 to
V368.

The last two gaps of the stress test of Landings 75 to 83, and one fault that measuring the second one showed.

| Before                                                                     | Now                                                                    |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Somebody could leave and stay Responsible for their draft reports          | The drafts are handed over, to somebody who writes reports (V366)      |
| A board asked who the reader is and what they may see again for every card | It asks once and reads all cards together (V367)                       |
| The 1,000th deal of a year was refused: its number was cut to the 100th's  | It is CRD-2026-1000, and stands after CRD-2026-999 on the board (V368) |

Menus: none added. Buttons: none added. One new message, in both languages.

## How fast

The corporate deals board on a database of made-up cards, on one machine, the page's own read:

| Cards | Before                                     | Now           |
| ----- | ------------------------------------------ | ------------- |
| 600   | 330 to 460 ms                              | 20 to 35 ms   |
| 3,000 | not possible: the 1,000th card was refused | 140 to 480 ms |

The funnel on the Overview reads the same cards: 740 ms before with 600 cards, 40 to 95 ms now.

## Good to know

- One migration, no registry sync: `20261224200000`. It replaces whole: `core.open_work`, `core.hand_over`,
  `core.test_users_remove`, `core.format_number`, `partner.partner_create`, `pipeline.card_row`, `pipeline.screen`,
  `pipeline.board`, `pipeline.partner_cards` and `overview.funnel_rows`.
- A board still sends and draws every card it holds. How a browser copes with thousands was not measured; if a board ever
  holds that many, "Show more" in a column is the next step.
- A name on a line of a draft report (a challenge or a next target) is part of its text and stays as typed.

## How it is proven

Database: LEAVE-05, PIPE-13, TESTUSERS-09 (11 deliberate breaks, and two older ones pointed at the new lines). Without a
browser: the count on the switch-off dialog (1). Nothing here was opened in a browser.
