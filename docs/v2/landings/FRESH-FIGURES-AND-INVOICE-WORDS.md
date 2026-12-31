# Fresh figures after a save, and invoice changes in plain words

31 Dec 2026 · branch `v2/c-fresh-figures-and-plain-invoice-words`, from the joined branch after 449 · decisions V898 and
V899. Both found while trying the text of the live walk on a private copy.

| Before                                                                                                     | Now                       |
| ---------------------------------------------------------------------------------------------------------- | ------------------------- |
| An invoice changed within 20 seconds of opening the Ledger: Finance kept the old revenue until you left it | The new figures, at once  |
| Activity after a cancelled invoice: "Invoice changed: Src, Status, Status raw", "Src: row: person"         | "Invoice changed: Status" |
| In Arabic, an invoice's fields had English names                                                           | Arabic names              |

Menus and buttons: none added. No database change: the saved data was right all along.

## Good to know

- `src/modules/finance/use-reads.ts` listens for a save by itself. Before, only a block on the screen did.
- `shownFields` in `src/ui/record/diff-words.ts` decides what is left out. A new field the app keeps for itself goes in its list.
- The history itself keeps every field; only the words on the screen changed.

## How it is proven

`landing-34b-a-window-coming-back-is-not-a-write.test.tsx` (two new cases) and
`an-invoice-change-reads-in-plain-words.test.tsx`, with 4 deliberate breaks. Looked at in a browser on a local copy.
