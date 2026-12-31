# Landing 98 — the menu is back to nine entries

24 Dec 2026 · branch `v2/c-menu-nine-entries`, from `v2/c-next-joined-after-445` (700a63cd) · tracker row 108 · V803 · no
migration, no new text.

## What changes on screen

| Role          | Menu before            | Menu now                                  |
| ------------- | ---------------------- | ----------------------------------------- |
| Admin         | 13 (Settings included) | 9                                         |
| Head, Manager | 12                     | 8                                         |
| Member        | 10                     | 7                                         |
| Viewer        | 8                      | 7 (Projects stays: a viewer has no Tasks) |

Now under another page, one button in its header: **Projects** in Tasks, **Discount codes** in Finance, **Appraisal** in
Achievements (beside Career view, which was there), **Activity** in the Overview. Each of the four says where it stands and
leads back. On a phone More is shorter by the same four.

## The simplicity gate (V633)

1. Adds: one button on Tasks, Finance, Achievements and the Overview. No screen and no field.
2. An existing pattern serves: the Career view's button on Achievements, now one shared component.
3. On a phone, Achievements has four buttons in its header, the most of the four pages.
4. Removed: four menu entries.

## Notes for whoever joins it

- `navFor` is no longer the list of start pages; `openTo` is. A person who starts on Projects still does,
  and Suppliers, Career view and Vision board can be picked too.
- Tests that looked for Projects, Discount codes, Appraisal or Activity in the menu now look under the page above.

Tests: `the-menu-shows-a-page-where-the-person-can-open-it` (unit), `landing-98-menu.spec.ts`, and the older menu specs.
Sabotages: `landing-98-menu.mjs` (6), and five older ones pointed at the moved lines.
