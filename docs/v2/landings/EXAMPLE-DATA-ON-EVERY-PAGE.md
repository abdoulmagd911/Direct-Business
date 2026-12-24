# Example data on Pipeline, Projects and Reports (V815; tracker row 100)

24 Dec 2026 · tools only: no product code, no migration, no access or setting change. Not run on the live workspace.

## Why

Pipeline, Projects and Reports are still empty in the live workspace. The example-data script of Landings 42 and 45 had
three cards, one project and no report, and could not add those without six organisations and six invoices beside them.

## The change

`v2/scripts/fixtures/enrich-test-data.mjs`:

- **Pipeline**: twelve cards. Corporate has one in each stage, won and lost included; Tenders has three; Partnerships has
  two open and one lost. None is signed, handed over or onboarded.
- **Projects**: four (on track, at risk, planned, done) with four steps; one of them was there before.
- **Reports**: two drafts, for the latest month and quarter that ended and have none, each with typed lines. Never issued.
- **`--pages`**: those three pages alone, on TEST client organisations that are already there. It adds no organisation,
  no other task, no achievement and no invoice, and stops when there is no TEST client.
- **`--clean`** takes the new records too. With `--pages` it removes only the names in the script's list; without it,
  every record named `TEST · ` on its pages, whoever added it. Use `--pages --clean` in the live workspace.
- **Other people's work stays**, and the run says so: a draft in which somebody has typed a line or a figure, and a
  project in which somebody has put a task of their own. A draft is known by its Next targets and Notes, never by its
  challenges, since the app copies open challenges into the next report; the example's challenges are saved as solved.

Every name is made up and begins with `TEST · `. All writes go through the app's own doors, as the TEST Admin.

## Verification (local test database only)

`node scripts/fixtures/enrich-prove-local.mjs`, after `supabase db reset --local`: write, write again (nothing added),
clean, then the same round with `--pages`. It reads the counts from the database, checks that the Finance figures end
where they started, and that every table the log says was filled is one the go-live reset wipes.

## Filling the live workspace

Only with the owner's Admin account signed in, from `v2/`, with the four `ENRICH_…` values set (see the script's head):

1. `node scripts/fixtures/enrich-test-data.mjs --pages` — the plan; nothing is written.
2. The same with `--write`. To take it back: `--pages --clean`.
