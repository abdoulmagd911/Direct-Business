# Bars at the foot of the phone

31 Dec 2026 · branch `v2/c-save-bar-at-the-foot-of-the-phone`, from `v2/main` (fd10f5af) · decision V897.

| Before                                                                                       | Now                                      |
| -------------------------------------------------------------------------------------------- | ---------------------------------------- |
| On a phone the save bar of New invoice and Edit invoice stood in the middle, over the Status | It stands just above the bottom bar      |
| The bar under selected rows (Partners, Tasks) floated too: 176 px above the foot on a phone  | 16 px above it, on a phone and on a desk |
| A field reached with the keyboard could stop under the save bar                              | It stops above the bar                   |

Menus: none added. Buttons: none added, moved or renamed. No other form uses such a bar.

## Good to know

- `--page-foot` in `AppShell.tsx` is the empty room a page keeps at its foot, the same sizes as before. A new bar that sticks
  to the foot takes it off its own `bottom`; outside a page it is 0.
- On a phone a refusal comes from the top of the screen while such a bar is there (`data-foot-bar`), so it never lies on Save.
- Three older deliberate breaks change the page's foot; they now name it by `--page-foot`.
- No table, function or setting changes.
