# Landing 88 — Backups, and the go-live reset

23 Dec 2026 · branch `v2/c-landing-88-backup-and-reset`, from `v2/c-landing-86-reports-and-fast-boards` · decisions V560
to V566. Nothing was run on the live database.

| Before                                                     | Now                                                                               |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| No backup anywhere                                         | A sealed copy of everything, kept outside the app, restored and compared (V560-1) |
| No tool to empty the app before the real data              | A reset with a preview, eight refusals and one transaction (V562)                   |
| The removal of the TEST users took six by their fixed ids  | It takes everybody marked or named TEST, and can be read first (V563)             |
| Three ways of coming in were named, the rest had no answer | Every session is a password one or follows the code door (V564)                   |

Menus: none. Buttons: none. No screen changed.

## Off until the owner acts

The nightly run needs a storage and six secrets (`GO-LIVE-RUNBOOK.md` §2). The reset needs his go on the day (§4).
GitHub shows and schedules a workflow only when its file is on the default branch: a small second pull request puts the
same two files there.

## For other landings

A new table must be put in one list of `v2/scripts/ops/reset-scope.json`; the unit test names it when it is missing.

## How it is proven

On local copies filled with made-up rows in every table: a backup restored into an empty database, all 154 tables, 12
sign-ins and 5 files the same; the reset rehearsed twice, the same 158 counts, numbers back at 1 and no session or file
left; eight refusals that changed nothing (`scripts/ops/rehearse.mjs`). The nightly run's own steps were run by hand on
one machine; the workflows themselves have not run on GitHub. The storage client was tried against a local S3 door, not
yet against the storage the owner will choose.

Database: TESTUSERS-10, TESTUSERS-11, SIGN-13 (4 deliberate breaks). Without a browser: two test files (8 breaks).
