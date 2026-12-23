# Landing 93 — Small faults fixed before go-live

24 Dec 2026 · branch `v2/c-small-faults-before-go-live`, from the head of pull request 445 · decisions V595 and V596.

| Before                                                                                 | Now                                                       |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| A downloaded file with Arabic letters in its name was saved under a broken name        | It keeps its name                                         |
| A failed upload, tried again, was listed twice                                         | It is listed once: Try again fills the same row           |
| An empty file, or a kind that is not accepted, said "could not be uploaded, try again" | It says the reason, and offers no Try again               |
| Escape did not close some Edit windows nobody had changed                              | It closes them, and still keeps one with typed words      |
| "People" on a colleague's page led to No access for anyone but an admin                | Only an admin sees that link; Back leads others to My day |
| A staff e-mail address could become a client's identifier                              | Refused, sub-domains too (V32, V595)                      |
| Undo removed a commission kind an invoice was using                                    | Refused while anything uses it (V595)                     |
| Undo of a new role or team was offered, then always refused                            | It works while nobody holds it (V595)                     |
| A status reason could change its meaning through a direct call                         | Refused (V595)                                            |
| A leaver kept the KPIs they were Responsible for                                       | They are handed over with the rest (V595)                 |
| Changing the appraisal month could give two reports over the same months               | Never (V596)                                              |
| A first year in the future closed Reports and My KPIs                                  | Refused (V596)                                            |

Menus: none added. Buttons: none added.

## Good to know

- Four migrations, `20261225110000` to `20261225110300`. No new table and no new setting.
- The block list moved from what the go-live reset wipes to what it keeps (`scripts/ops/reset-scope.json`).
- A role or team taken back by Undo stays in the database, switched off, under a code of its own. A team shows as retired.

## How it is proven

Database: STAFF-01, REASON-01, UNDO-08, LEAVE-06, RPT-05, MORE-09 and a line in MORE-06, with 16 deliberate breaks. Without
a browser: the download, the upload, Escape in both languages and the names of periods, with 7 more. In a real browser,
English on a PC and Arabic on a phone: the People link, Escape, a refused file (with 1 more), and, on a local copy with real
file storage, files with Arabic names saved under their own name and a cut-off upload listed once.
