# Landing 66 — Partner records and discount codes

23 Dec 2026 · base `04055fa` (Landing 62b) · target `v2/main` · branch `v2/g-landing-66-partners-codes` · by pull
request.

From the fix plan of 2 Dec (`egm-fix/FIX-PLAN-2026-12-02.md`, Batch 2): findings F-01, F-04, F-05, F-06, F-07 and
F-10 to F-14. It follows V680 (new, this landing), V98 (the two sides of one organisation), V156 (the words the app
never says are for the app's own wording), V128 (one request, one Undo) and the codes rule of 4 Nov ("only Full
records a use or an attribution").

## What each finding was on today's code, and what changes

| Finding | On `04055fa` | What changes |
| --- | --- | --- |
| **F-05** Seeded partners cannot be saved (blocks work) | **Still there.** Edit and New asked the trade name for the words the app never says on its own screens. "Company" is one of them, so a record already named "… Company" failed the check with the name it came with, and Save stayed off whatever was changed. The database never refused such a name. | An organisation's name is its own, not the app's wording: Edit and New no longer ask it for those words. Save is off only while the trade name is empty. |
| **F-06** Tier offers no None (blocks work) | **Still there, in two places.** The box listed the tiers only; and the database dropped an empty tier with the other empty values, so a tier once set could never be taken off by any door. | "None" is a choice of its own in the side's dialog and in New. A tier named as empty is cleared by the database; a change that does not name the tier leaves it. One Undo puts it back. |
| **F-04** Removing the primary contact leaves no primary (wrong data) | **Still there.** | The same request makes the contact added first among those that stay the primary one. The confirmation says so before it is pressed. One Undo takes all of it back. A removed primary brought back from Recently deleted comes back without the mark, so there is never a second primary. |
| **F-01** Sort lost on Back (cosmetic) | **Still there** (the code said so: "the sort is not in the address"). | The sort is in the address (`?sort=owner_id.desc`). Back from a record, a refresh, a shared link and a saved view keep it; a chip, a card or a search no longer resets it. Sorting still happens on the rows already read: no new read, no new step in the history. |
| **F-07** "Partner files" on a supplier record (cosmetic) | **Still there.** | The heading names the side the record is open on: "Supplier files" under Suppliers. |
| **F-10** Code detail missing links (cosmetic) | **Partly there.** The page had "View in Finance", but since Finance has tabs (Landing 58) that address opened the Overview with the Ledger put away, in a period that may hold none of the code's invoices. | The link opens the Ledger tab, filtered to the code, over the days its recorded uses span. It is offered to a reader of Finance only (anyone else met "no access" there). |
| **F-12** Use rows lack link and reason (cosmetic) | **Partly there.** A use's stored Direct link was shown; its reason was stored and never shown; the invoice number was plain text. | Each use shows the reason typed with it, who recorded it and when; its invoice number opens that invoice's day in the Finance Ledger (the place the top search opens an invoice at: no invoice has a page of its own). A partner the code is shown under is a link to its record, with its reason. |
| **F-11** No upload on code detail · **F-13** No add-use control · **F-14** No attribution add/remove (blocks work) | **Already there, for a person at Full on Discount codes** (an admin and a head by role): the files section with its picker, "Record a use", "Show under a partner" and each Remove — since Landings 31 and 32. A manager, a team member and a viewer hold **View** on Discount codes by their role (the rule of 4 Nov), so they are offered none of the three. Which role the tester used cannot be told from here. | **Nothing is changed here.** An admin can give a role or one person Full on Discount codes today, by clicks: Settings → People & access. Whether a manager should start at Full is the owner's decision (below). |

## Decisions taken (please confirm or overrule)

1. **An organisation's name is never checked against the app's wording list.** A real organisation may be called
   "… Company", and Settings already lists "company" among the ordinary words of a name. The wording rule still holds
   for everything the app itself says.
2. **Who becomes primary** when the primary contact is removed: the contact added first among those that stay. It
   is one press to change (Edit a contact → Primary contact).
3. **A use the promo import recorded shows no reason**, because none was typed. Nothing is invented.
4. **The Arabic words are drafts** for the Arabization pass: «ملفات المورد», «فتح الفاتورة {number} في المالية», and the
   sentence on removing the primary contact.

## Needs the owner's decision

- **Should a manager start at Full on Discount codes?** Today: admin and head Full; manager, team member and viewer
  View. If F-11, F-13 and F-14 were found as a manager, this is the whole of them. Recommendation: yes for a manager
  (a manager already holds Full on Finance and on organisations); a team member stays at View. It is one role row
  and no build.
- **A Direct link for the code itself** (F-10's "direct"): each use carries its own stored link, but a code has no
  stored address to open in Direct. Adding one needs to know where it comes from: typed on each code, or one address
  pattern kept as a setting.

## Database — forward-only

Migration `20261223060000_partner_primary_contact_tier_cleared_code_reasons.sql`:

- `partner.contacts_remove` and `partner.side_put`: the statements the database held, word for word, with only the
  marked lines changed.
- `finance.codes_reasons` and `api.codes_reasons` (new): the reasons, the person and the time behind a code's uses
  and partners, for anyone who reads the Discount codes page. It is a read of its own so that `finance.codes_detail`
  (the figures) is not redefined here.
- No table, no column, no existing row changes. No money figure can move.
- The grants snapshot gains the two new functions, for signed-in people only (`supabase/grants.expected`).
  `src/core/db/database.types.ts` gains `codes_reasons` — **written by hand** in the generator's own form, because the
  generator needs the Supabase stack; the checks on GitHub compare it.

## Tests

- **Database** — `CON-01` (the primary contact), `SIDE-03` (the tier), `CODE-04` (the reasons). Five sabotages:
  `removing-the-primary-contact-leaves-none`, `the-removed-primary-keeps-its-mark`, `a-tier-named-empty-stays`,
  `the-codes-reasons-are-open-to-anyone`, `a-removed-use-keeps-its-reason-on-the-page`.
- **Unit** — three files, 35 tests, English and Arabic:
  `landing-66-a-seeded-partner-saves-a-tier-comes-off-and-the-list-keeps-its-sort`,
  `landing-66-the-list-reads-its-sort-from-the-address-and-writes-it-back`,
  `landing-66-a-code-links-to-its-invoices-and-says-why`. Sabotages: `tests/sabotage/landing-66.mjs` (19).
- **Browser** — `tests/e2e/landing-66-partner-records-and-codes.spec.ts` (three tests, one at 375 px), sabotages
  `tests/sabotage/landing-66-e2e.mjs` (5).
- **One older test follows the change**: `a-code-opens-as-its-own-page-in-the-finance-look` pinned the old
  `/finance?code=…` address; it now pins that a reader with no level on Finance is offered no link.

## Verification (the builder's machine — a cloud container, plain Postgres 16, made-up data)

| Check | Result |
| --- | --- |
| Base equals `v2/main` (`04055fa`) before editing | yes |
| `pnpm typecheck` · `pnpm lint` · `pnpm format:check` · `pnpm checks` | exit 0 · exit 0 · exit 0 · 19 green |
| Unit tests (`pnpm test`) | 2,063 passed, 0 failed (270 files; 2,028 before + 35) |
| SQL suite, a fresh database from zero, plain Postgres 16 | 406 passed, 0 failed (403 before + `CON-01`, `SIDE-03`, `CODE-04`) |
| Sabotage — unit, check and lint: every one this change could have broken (`--changed-since v2/main`), the 19 new ones among them | 220 sabotages, 222 target runs, all red as they must be (219 in one run; the one added after it, on its own) |
| Sabotage — SQL: the 5 new ones | all red as they must be |
| Browser test and its 5 sabotages | **written, not run here** — they need the Supabase stack, which was not this builder's to start on the shared machine. The automatic checks on GitHub run them. |
| `database.types.ts` against the generator | **not run here** (the generator needs the stack): `codes_reasons` was added by hand in the generator's form. GitHub's "types match the migrations" check decides. |
| The SQL suite on the Supabase stack, and Supabase's advisors | **not run here** — GitHub runs them. |

## Live checks, after it is live — for Rocky (one step at a time; cancel wherever a dialog opens)

1. Partners → open "TEST Seed Company 01" → Edit. Save is on. Cancel.
2. Same record → ⋯ → Change Partner → Tier: "None" is the first choice. Cancel.
3. A TEST record with two contacts → the primary contact's ⋯ → Remove: the question says the other contact becomes
   primary. Cancel.
4. Partners → press the Owner column → open any record → Back: the list is still sorted, and the address ends in
   `sort=owner_id`.
5. Suppliers → open any supplier: the files box says "Supplier files".
6. Discount codes → open a code with recorded uses: each use's invoice number is a link, a use recorded by hand shows
   its reason, and "View in Finance" opens the Ledger tab.
7. Finance → Year to date: Revenue, Cost and Profit are what they were before the deploy.
