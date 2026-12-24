# Tracker row 48: a client's own credit limit

Branch `v2/c-client-credit-limit`, on top of pull request 445. Decisions V589 and V590. The database already kept
the limits (`api.credit_limit_set`, `CRL-01`); no screen showed or set one. The branch also holds two fixes to loading
from a file, found in the rehearsal of row 118 (see LANDING-90.md; one migration, `20261225130000`, functions only).

## After the review of 24 December

Two gaps, both closed by `20261225131000` and a registry sync:

- Undo of a limit asked only for Full on the client's page. It now asks for the right to set one (`audit.undo_allowed`).
- Activity showed a limit to a person without Finance, and the client's account manager got a notice of it. A limit now
  has its own level (`partner.credit_limit_level`: none without Finance) and no owners, so Activity, its search, filter
  and count, history, notices and Recently deleted all leave it out.

## A merge keeps the limit

A merge left the merged organisation's limit on the archived record and said nothing. `20261225132000` moves it when the
kept one has none; when both have one, the kept one's stands and the answer carries the other as `credit_limit_left`
(only to a reader of Finance). Whoever merged may undo the merge, but a person without Finance cannot undo one that moved
a limit: an admin or a head does. **No screen merges organisations today**, so there is no preview to show the other limit
in; a merge screen, when built, shows `credit_limit_left`.

- Where: a record, Overview, the Client side, "Credit limit". Buttons added: one, "Set its own limit" or "Change limit".
- Who sees it: Finance, View or more. Who sets it: an admin or a head of department who may write the client side.
- Code: `src/modules/partners/credit.ts` (which limit is in force) and `screens/record/CreditLimitField.tsx`.

## Tests

- `supabase/tests/partner/CRL-02-…sql`, with three deliberate breaks, and `MRG-03-…sql`, with two.
- `tests/unit/partners/row-48-a-clients-own-credit-limit.test.tsx`, four deliberate breaks in `tests/sabotage/row-48.mjs`.
- `tests/e2e/row-48-a-clients-own-credit-limit.spec.ts` (set, Undo, Prepaid only, a manager reads only) and
  `row-48-arabic.alone.spec.ts` (phone, Arabic).

## Not here

- The outstanding amount beside the limit, and a warning when a client is over it: Finance shows what is owed.
- A company-wide limit is still changed in Settings only.
