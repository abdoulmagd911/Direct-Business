# Landing 63 — Finance entry integrity

22 Dec 2026 · base `04055fa` (Landing 62b) · target `v2/main` · branch `v2/f-landing-63-finance-entry` · by pull request ·
the Finance lane.

From the fix plan of 2 Dec 2026 (`egm-fix/FIX-PLAN-2026-12-02.md`, findings A1–A4, "wrong data"), on the owner's word of
15 Dec to go ahead with the recommendation. It follows V611 (cost is the approved expenses; an expense is never revenue),
V622 (every row typed by hand is edited and removed in the app, each change logged and undoable), §3.5 (an invoice
belongs to the partner its clues name, or to the one a person pinned), Landing 56 (Own changes its own clients'
entries only) and the owner's main rule: nothing is hard-coded.

## What was found on today's code

| | Finding | On `v2/main` today |
|---|---|---|
| A1 | A price of −500 was kept as a real invoice | **Still there.** Neither the form nor the database looked at the sign of an amount. |
| A2 | An expense of 200 "left out of the invoice total (500 shown, should be 700)" | **Partly a reading, partly a real gap.** By the money rules an expense is cost and is never added to an invoice's total, so 500 is the right total. The real gap: after the save the expense was shown nowhere unless the invoice was already fully paid, and the form added nothing up. What exactly was typed on 2 Dec cannot be told without the live site. |
| A3 | Typed customer names discarded; invoices saved under the wrong partner or "No partner" | **Still there.** The form had three plain boxes (Client ID, Name, Email). A name typed as words matches no partner by design, and nothing said so. |
| A4 | A manual invoice has no edit or remove | **Still there.** The database doors exist since V622 (`finance_row_edit`, `finance_rows_remove`); no screen called them. |

## What changes

1. **An amount is never below zero (A1).** On New invoice a total, a price, a quantity or an expense amount below zero
   stops the save in its own box ("Cannot be below zero"), before anything is sent. The database refuses it too, on add
   and on edit, so no other route keeps one. Zero is still an amount.
   - It is a **setting**, not a rule written in code: Settings → Finance → "Allow an amount below zero on an invoice, a
     line or an expense typed by hand". It starts **off**. Turned on (for credit notes typed by hand, one day), both the
     form and the database accept it at once.
   - The import is a different door and is not touched. A receipt keeps its own rule (a refund is a receipt below zero).
2. **The expenses are shown with the invoice, apart from its total (A2).**
   - While typing, a small card adds up what is typed: the lines, the approved expenses, the expenses not approved
     yet — plain sums, with the line "An expense is cost. It is never added to the invoice total…". No Revenue, Cost or
     Profit is worked out before the save (that stays the database's to say, as before).
   - If a total is typed that is not what the lines add up to, the form says so in one line (it does not block).
   - After the save, the "Last saved" record also shows the **partner**, the **customer** as typed, the **cost**
     (approved expenses) and the **expenses not approved yet**, read back from the database.
3. **The partner is picked, never guessed from words (A3).**
   - The Customer card starts with a **Partner** box: search by name or number and pick, the same picker as elsewhere.
   - Once picked, the partner's **Client IDs** are offered (one is filled in; several are a choice; "No Client ID" is a
     choice too). A person at Own is offered the Client IDs of their own clients only.
   - One line under the boxes always says where the invoice will be kept: under the picked partner, "or not saved at
     all" — or, with none picked, under "No partner" unless its Client ID or email is a partner's.
   - The database makes the pick a rule: the saved invoice is under the picked partner by its own clues; or, when its
     clues match nothing, it is pinned to it (the existing entry pin; Full on Finance, as before); or the **whole save is
     taken back** with the words "This invoice's Client ID or email belongs to another partner (number)…". Nothing is
     saved under a partner the person did not pick.
   - A typed name is kept as typed on the invoice and shown on the saved record.
4. **A saved invoice opens to be changed or removed (A4).** A new screen, **Edit invoice**, is the same form opened on
   one invoice.
   - Reached from: **Edit** on the "Last saved" record; **Edit** on a ledger row recorded here (counted, not yet counted
     or not counted).
   - Save sends only what changed — a field, a line, an expense — each as its own logged request with the version it
     was read at; a refusal takes the whole edit back. One toast with Undo.
   - **Remove invoice** asks for the reason, archives the invoice (nothing is deleted) and offers Undo.
   - Opening an invoice changes nothing by itself: no Client ID is filled in for it, and the box shows the Client ID it
     already carries. Save with nothing changed sends nothing.
   - The number and the kind are not changed on an edit. A monthly invoice is not offered (it is changed at its
     transactions, as before), nor is a row that came from the import list.
   - Who may: Full on Finance, or Own when the invoice is under a client that is theirs — the doors' own rule. Anyone
     else who opens the address reads why in words; no form is drawn for a save that would be refused.

**Not changed:** every figure and every rule of what counts; the import; receipts; who has which level.
**No data was changed on live.** The two stuck TEST invoices of 2 Dec stay where they are until this is live; then they
are removed from this screen (Finance → Ledger → Not yet counted → Edit → Remove invoice), by the holder of the Admin
login.

## Decisions taken (please confirm or overrule)

1. **Negative amounts are a setting, off to start.** The other choice was a fixed rule.
2. **An expense is never added to the invoice total.** If the owner does want 700 in that example, that is a change to
   V611 and needs his word; nothing here moves a figure.
3. **A typed total that differs from the lines' sum is said, not refused.** A Payments invoice can carry a total its
   lines do not add up to; blocking it would stop real entries. Say the word and it becomes a refusal.
   *(24 Dec 2026: a refusal now, on what is typed by hand only: V821, Landing 100.)*
4. **No partner picked is allowed** (an individual is a real customer, V613) but is always said on the form.
5. **Taking the partner off an invoice on the edit screen does not un-match it**: its Client ID or email still decide.
   To move it, change the Client ID, or pick the other partner.
6. **No new V-number is written into `DECISIONS.md` here.** This lane was given no number range and another builder is
   editing in parallel; the architect assigns the number for the setting (decision 1) at merge.
   *(At the merge, 23 Dec 2026: it is V682.)*
7. **The Arabic words are drafts** for the Arabic pass.

## Database

Migration `20261224011000_finance_entry_integrity.sql` — forward-only, no existing row changes:

- `finance.row_values` again, word for word, with one block added: a negative amount is refused unless the setting
  allows it (`finance.entry_negative_allowed`).
- New reads: `api.finance_entry_rules` (what the form is told), `api.finance_invoice_card` (one invoice with its lines,
  expenses, sums, partner and `may_edit`), `api.finance_partner_client_ids`.
- New door: `api.finance_invoice_partner_pick` (already its match / pinned / refused).
- `20261224011100_core_registry_sync.sql` — the registry resync for the new setting `finance.entry_negative_amounts`
  (generated). **If another lane's landing also carries a registry resync, run `pnpm registry:sync` once more after
  both are merged**, so the last one holds both.
- The grants snapshot gains the eight new functions, for signed-in people only. The generated `api` types were checked
  against the local stack (`gen-types --check`: matches).

## Tests

- Database `FEI-01` (47 checks: A1 on add and edit, the setting on and off; A2 the card's sums against the counted
  figures; A3 matched / pinned / refused / Undo; A4 who may, edit with version, remove, Undo). Six sabotages, each red
  for its own reason: `a-negative-price-is-kept-as-a-real-invoice`, `the-negative-setting-is-not-asked`,
  `an-expense-waiting-is-added-to-the-cost`, `a-picked-partner-is-overruled-in-silence`, `the-card-lets-anyone-edit`,
  `own-reads-any-partners-client-ids`.
- Unit `landing-63-finance-entry-integrity.test.tsx` (27 tests, English and Arabic). Eleven sabotages in
  `tests/sabotage/landing-63.mjs`, each red.
- Browser `landing-63-finance-entry-integrity.spec.ts` (3 tests: the whole walk at 1440 px; the wrong pair refused; the
  edit screen at 390 px and a person who may not change it). Three sabotages in `tests/sabotage/landing-63-e2e.mjs`.
- Older sabotages, because the form changed: `new-invoice-has-two-save-buttons` (Landing 31) is re-pointed at the
  form's new header line and is red again; the Undo of a save is one helper now, so `new-invoice-undo-leaves-the-lines`
  still finds its line exactly once. Every one of the 1,520 declared sabotages was checked to still find its code.

## Simplicity gate

- Menus: none added. New invoice gains one box (Partner) and one small card (the sums); the Client ID box is the same
  box, now a choice when a partner is picked.
- Buttons by role — New invoice: Cancel, Save + new, Save (unchanged). Edit invoice: Cancel, Remove invoice, Save.
  A ledger row recorded here: one "Edit" link for Full, and for Own on their own clients; Viewer: none.
- Phone: the edit screen keeps the three actions in the bar at the foot of the screen, as New invoice does.

## Files

`v2/supabase/migrations/20261224011000_finance_entry_integrity.sql`, `20261224011100_core_registry_sync.sql`,
`v2/supabase/registry.json`, `v2/supabase/grants.expected`, `v2/src/modules/finance/module.ts`, `invoice-form.ts`,
`screens/NewInvoice.tsx`, `screens/new-page.tsx`, `screens/FinanceReport.tsx`,
`v2/src/app/(app)/finance/invoice/[id]/page.tsx`, `v2/src/core/db/database.types.ts`, `v2/messages/en.json`, `ar.json`,
the tests and sabotages above, and this note.

## Verification

See the builder's report for the counts of this run.
