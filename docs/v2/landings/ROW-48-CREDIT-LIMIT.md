# Tracker row 48: a client's own credit limit

Branch `v2/c-client-credit-limit`, on top of pull request 445. Decisions V589 and V590. No migration for this row: the
database already kept the limits (`api.credit_limit_set`, `CRL-01`); no screen showed or set one. The branch also holds
two fixes to loading from a file, found in the rehearsal of row 118 (see LANDING-90.md; one migration, functions only).

- Where: a record, Overview, the Client side, "Credit limit". Buttons added: one, "Set its own limit" or "Change limit".
- Who sees it: Finance, View or more. Who sets it: an admin or a head of department who may write the client side.
- Code: `src/modules/partners/credit.ts` (which limit is in force) and `screens/record/CreditLimitField.tsx`.

## Tests

- `tests/unit/partners/row-48-a-clients-own-credit-limit.test.tsx`, four deliberate breaks in `tests/sabotage/row-48.mjs`.
- `tests/e2e/row-48-a-clients-own-credit-limit.spec.ts` (set, Undo, Prepaid only, a manager reads only) and
  `row-48-arabic.alone.spec.ts` (phone, Arabic).

## Not here

- The outstanding amount beside the limit, and a warning when a client is over it: Finance shows what is owed.
- A company-wide limit is still changed in Settings only.
