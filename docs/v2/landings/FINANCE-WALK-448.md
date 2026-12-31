# What the Finance walk of 31 Dec found

31 Dec 2026 · branch `v2/c-round-after-448`, from 2e32bfbd (pull request 448) · decisions V854 to V856 · one database file,
`20261225214000`. A person signed in and walked every Finance page on made-up data. Revenue, cost and profit were right on
every page; these six were not, and none of them moves a figure of revenue, cost or profit.

| What was wrong                                                                             | Now                                                      |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| Received left out a paid sale that waits for its invoice                                   | It is in, for the period and for its partner (V854)      |
| Income by service of a closed month followed later files, and "Not split" went below zero  | The close keeps the split (V855)                         |
| Closing a month put "Waiting for issuing" and "Missing transaction" on sales that had none | The close adds no warning (V855)                         |
| An invoice moved to another partner after the close left no note                           | "Moved to another partner" stands under the month (V856) |
| The Overview said no check fails while Checks named a number counted twice                 | The Overview counts it (V856)                            |
| A sale paid after its month was closed stood under "Not fully paid yet"                    | It says "Paid after its month was closed" (V856)         |

## Good to know

- A month closed before this change has no kept services: its Income by service goes on being read as it is.
- Not changed: an invoice typed here as Fully Paid with no receipt still shows its amount under Remaining, since Received reads
  the receipts typed here. Owed says nothing is outstanding.

Tests: LED-02, FCL-11 and two unit tests, with eleven deliberate breaks.
