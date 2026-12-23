# Landing 67 — the Finance reading screens

22 Dec 2026 · base Landing 63 (`v2/f-landing-63-finance-entry`) · target `v2/main` · branch
`v2/f-landing-67-finance-reading` (stacked on Landing 63) · by pull request · the Finance lane.

From the fix plan of 2 Dec 2026 (`egm-fix/FIX-PLAN-2026-12-02.md`: A5–A16, F-08, F-09), on the owner's word of 15 Dec to
go ahead with the recommendation. Reading screens only: **no figure that counts is redefined**.

Each finding was first looked for on today's code, and the Finance tabs were walked in a real browser against a local
copy of the app with made-up data. The plan gives A8–A16 as one block of nine cosmetic items and names only four of
them; the stress-test notes do not list them either.

## What was found on today's code

| | Finding | On today's code |
|---|---|---|
| A5 | Import tab shows only Step 1 | **Could not find a defect.** The tab names all three steps (Choose file › Review › Done) and shows the first step's two boxes; Review and Done open once a partner and a file are chosen — that is how it was built, and the import browser tests walk all three. Whether something else stopped the 2 Dec round cannot be told without the live site. **Not changed.** |
| A6 | Ledger Client ID filter + Apply does nothing | **Still there, two causes.** (1) Text with no digit in it was read by the database as "no filter", so Apply answered everything. (2) Apply, Clear and a saved view dropped the tab from the address, so a refresh or a shared link of a filtered ledger opened Overview. A real Client ID did filter. **Fixed.** |
| A7 | "Is it counted?" ignores the ledger filter | **Still there.** The table under the ledger always added up every row of the period. **Fixed.** |
| A8 | "Income by company" should say Partner | **Still there** (kept on purpose since Landing 34, as the owner's own words of 19 Nov). **Changed** — see the decision below. |
| A9 | Raw keys `is_consolidated` / `consolidated_proforma_id` in Settings | **Still there**: two entries of the Import column list were named by their raw field words. **Fixed.** |
| A10 | Member and Viewer see only 4 Finance tabs (Import absent) | **As built, and already a setting.** Importing is an extra a person is given (Settings → People & access), on by role for an Admin and a Head. A person without it has no Import tab. **Not changed.** |
| A11 | Missing spaces | **Found three on the Finance cards**: a card's title ran into where its figures are read from ("Ledger· Unified ledger"), a figure into its unit ("500SAR"), the dash into its words ("—Not known yet"). They looked right on screen (a margin) and were wrong as text — read aloud, copied or searched. **Fixed.** |
| A12–A16 | "the rest of the nine" | **Not identified.** The plan does not name them and the notes do not list them. |
| F-08 | No Import tab for Manager; import-batch links land on the generic Overview | First half: **as built, and already a setting** (see A10) — a Manager is given the import extra by an admin, by clicks. Second half: **still there** — a file's link to its import opens `/finance`. The link is written by a shared function of the Files list, outside the Finance lane; **not changed here** (one line, see "For the owner / the architect"). |
| F-09 | Headline says "Total collected" not "Revenue" | **Not on a Finance page.** The Finance headline says Revenue. "Total collected" is a column of the Discount codes page, another builder's lane. **Not changed here.** |

## What changes

1. **The Client ID filter (A6).**
   - Apply, Clear and a saved view keep the Ledger tab in the address (`…/finance?tab=ledger&client=…`): a refresh, Back
     or a shared link opens the same filtered ledger.
   - A Client ID is a number. Text with no digit in it is said under the box ("A Client ID is a number") and is not
     applied. The database refuses it too, in words, instead of answering everything.
2. **"Is it counted?" follows the ledger (A7).** With a partner, a Client ID, an invoice type or a discount code
   chosen, the table under the ledger adds up the same view and says so beside its title ("Same filters as the ledger").
   Its counted revenue then equals the ledger's revenue for that view (tested: difference 0). With no filter it is the
   table it always was, from the same read.
3. **"Income by partner" (A8).** The heading of the ledger's table by partner, and the link to it beside Income by
   service. The wording check no longer lets the old label through: the word is refused everywhere again.
4. **Two import columns named in words (A9).** In Settings → Finance → Import column: "Monthly invoice (yes or no)" and
   "Monthly invoice no." (Arabic drafts beside them). Only the name on screen, and only where it was still the raw word:
   a name someone has typed since stays. The header the import matches is the export's own word and is untouched.
5. **Spaces as text (A11).** On every Finance card, the title and its source, a figure and its unit, and the dash and
   "Not known yet" are now apart as text too. Nothing moves on screen.

## Decisions taken (please confirm or overrule)

1. **"Income by company" → "Income by partner".** On 19 Nov the owner asked for "Income by company" by those exact
   words (Landing 34, item 18) and the wording check was given one exception for it. The 2 Dec round lists it as wrong
   and the rule given for this build is "Partner for a company", with no exception. The newest word was followed; the
   exception is removed. **If the owner still wants his words of 19 Nov, say so and it is one line back.**
2. **The Import tab stays an extra** (A10, F-08). Giving it to every Manager is a click in Settings → People & access
   → Access for whoever holds the Admin login; it was not changed in code, because a role's starting extras are written
   only once and a code change would not reach the live database anyway.
3. **A Client ID with no digit is refused, not treated as "match nothing".**
4. **No registry change in this landing**, so no new registry resync; the one of Landing 63 stays the newest.
5. **The Arabic words are drafts** for the Arabic pass.

## For the owner / the architect

- **A5**: please say what was pressed on the Import tab on 2 Dec (was a partner chosen, and a file?). On today's code
  the three steps work; nothing was changed.
- **A12–A16**: the five cosmetic items the plan does not name. Send the list and they go into the next Finance landing.
- **F-08, the import link**: `core.file_record_label` gives an import batch the link `/finance`. `/finance?tab=import`
  would open the Import tab. It is one line in a function shared with the Files list (tasks, notes, partners), so it was
  left for whoever owns that function, to avoid two lanes redefining it at once.
- **F-09** belongs to the Discount codes page (`pages.codes.columns.totalCollected`).
- Seen on the way, outside this lane: the partner picker's box reads "Search organisations by name or number" (My day's
  wording, shared by the import and the new invoice form); the Arabic names of the other Import column entries are
  still the English header words (data in the list, editable in Settings); "Not fully paid imports" on the ledger's
  count line does not follow a Client ID filter (it is inside the ledger's large statement; left for a landing that
  reworks it).

## Database

Migration `20261223020000_finance_reading_filters.sql` — forward-only:

- `finance.unified_ledger` again (the small outer statement only), with one block added: a Client ID with no digit is
  refused. The large statement behind it, where every counted figure is worked out, is untouched.
- New read `finance.counted_by_month_filtered` / `api.finance_counted_by_month_filtered`: the statement of
  `finance.counted_by_month` with the ledger's filters. `finance.counted_by_month` itself is left exactly as it is.
- Two rows of `finance.import_map` renamed (name only, where still raw), logged as a system change.
- The grants snapshot gains the two new functions, for signed-in people only; the generated `api` types were checked
  against the local stack (`gen-types --check`: matches).

## Tests

- Database `LFT-01` (27 checks). Four sabotages, each red for its own reason: `a-client-id-with-no-digit-filters-nothing`,
  `is-it-counted-ignores-the-partner`, `is-it-counted-ignores-the-client-id`,
  `is-it-counted-skips-the-imported-rows-of-the-view`.
- Unit `landing-67-the-finance-reading-screens.test.tsx` (11 tests). Seven sabotages in `tests/sabotage/landing-67.mjs`.
- Browser `landing-67-finance-reading-screens.spec.ts` (2 tests). Two sabotages in `tests/sabotage/landing-67-e2e.mjs`.
- Older tests, because a label changed on purpose: the Landing 34 unit test and its two sabotages now hold "Income by
  partner" and an empty exception list (the sabotage puts the exception back and must go red); the Landing 34 browser
  test reads the new heading. No test was loosened: each still checks the same thing with the new words.

## Simplicity gate

No menu, tab or button added or removed for any role. One line of words can appear under the Client ID box; the table
under the ledger names its view beside its title.

## Files

`v2/supabase/migrations/20261223020000_finance_reading_filters.sql`, `v2/supabase/grants.expected`,
`v2/src/modules/finance/ledger.ts`, `screens/FinanceLedgerSection.tsx`, `screens/CountedTable.tsx`, `screens/parts.tsx`,
`screens/FinanceReport.tsx`, `screens/FinanceChecks.tsx`, `v2/src/core/db/database.types.ts`,
`v2/scripts/checks/screen-words.mjs`, `v2/messages/en.json`, `ar.json`, the tests and sabotages above, and this note.

## Verification

See the builder's report for the counts of this run.
