# Small faults from the phone walk of Projects, Reports, the Vision board and Career

31 Dec 2026 · branch `v2/c-small-faults-from-the-phone-walk`, from the head of pull request 449 · decision V895.

| Before                                                                                           | Now                                                                       |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| In a report, a line with a day, a person or Solved and no words was dropped, and it said "saved" | Nothing is saved, and the line says "Write the line, or remove it"        |
| A day in a report that cannot be read turned red and greyed Save, with no reason                 | Save answers "Write a day like 24 Dec 2026, or leave it empty" at the box |
| "Contract signed with —: …" when an achievement has no partner                                   | "Contract signed with a partner: …", in Arabic «توقيع عقد مع شريك: …»     |
| "Change what shows" on the Vision board and Career opened the top of Settings, Targets           | It opens at the setting itself                                            |
| On a phone a long setting squeezed its Change button until the word touched its edges            | The button keeps its width                                                |
| In Career, the day beside an achievement could break over two lines on a phone                   | The day stays on one line                                                 |

Menus: none added. Buttons: none added.

## Good to know

- One migration, `20261225231900`: `perf.line_of` with the same signature. No new table, setting or grant. A report that
  is already issued keeps the words it was issued with.
- Emptying a saved line and pressing Save used to remove it. It is now removed with its Remove button.
- The other lists that are saved together were read for the same fault: report figures and set-up, invoice lines and
  expenses, grade bands and points tables, Pipeline and Projects set-up each refuse what they cannot keep. A note's
  checklist leaves out an item with no words, which holds nothing else.

## Left as they are

- Cancel closes a window with unsaved words, by the rule of the app's windows: Escape and a tap outside do not, Cancel
  always can.
- The "saved" message at the foot of a phone can cover the next window's buttons for a few seconds. Where these messages
  stand was tried and decided on 13 November.
- The grey Partner box in Edit project: a project with tasks keeps its partner (OLD-018). A line saying so would be a
  hint, which the app does not print (V11).

## How it is proven

`tests/unit/reports/a-line-that-cannot-be-kept-says-why.test.tsx`, and the Vision board's and Career's own tests, with 4
deliberate breaks; ACH-22 on the database with 1. The button and the day were looked at on a phone-size screen.
