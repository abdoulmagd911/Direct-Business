# Landing 96 — One live discount code per organisation per service

24 Dec 2026 · base `v2/c-next-joined-after-445` (`20f93f90`) · target `v2/main` · branch
`v2/c-landing-96-one-code-per-service` · tracker row 154 · decisions V781, V782 (building V471).

## What changes

1. The database refuses a second live code of one organisation for a service another one covers on the same day. A code
   with no services named covers them all. The refusal names the other code. "A second needs a manager" is gone (V471).
2. **Add identifier → Discount code** takes the services, the channels, the discount and who approved it. The last two are
   needed as soon as a scope is picked; a code with none of the four is saved as before and covers every service.
3. A code's page shows its **Terms**, the newest first, with **Change terms** and **Set last day** for whoever may add a
   code. New terms start on a day; the earlier ones stay.
4. The channels (Website, App, Corporate system) are a list in Settings → Partners. The setting is now called "One live
   discount code per organisation and service" and keeps its value.
5. The import's preview and the Ledger say "Held: the partner has another live code for the same service", beside the
   two they already said (no code found, more than one code with this text).
6. A merge moves a code with its terms. When the two organisations' codes share a service it is refused: set a last day or
   change the services first.

## Database

`20261225193000_partner_one_code_per_service.sql` and the registry sync `20261225193100_core_registry_sync.sql`, which must
stay last: make it again after joining. New table `partner.code_channel`, in the KEEP part of the reset list.
`identifier_add` loses `p_second_code` and gains the terms; `code_terms_add` gains the channels; `code_end` is new.
Newer versions of `partner.partner_merge`, `core.list_uses`, `finance.codes_detail`, `work.import_record_code`,
`work.import_code_check` and `partner.identifier_guard`: compare them when another branch changes one.

## Worth knowing

- Codes already stored are not touched. Two that share a service are put right by new terms or a last day on one of them:
  a change is refused only for the services and days it newly gives to both.
- A last day in the past can take invoices, and so revenue, off the partner (V28). The window says so.
- Older, not changed: when two organisations are merged, the moved code's page shows no uses; they stay on the old record.
- The rule waits for the end of a request, so a code and its terms are undone together. An Undo that breaks it is refused
  when it is saved, in words.
- Two channels do not split a service: V471 speaks of services and dates only.

## Tests

`CODE-05`, `CODE-01`, `tests/unit/codes/landing-96-…`, `tests/e2e/landing-96-….alone.spec.ts` (PC, phone, Arabic), and ten
deliberate breaks.

## Not here

- Countries, volume steps and the review day have no field on a screen; those already stored are kept by a change.
- Loading a list of promo codes from a file (P7-4) is not built, so the import checks the one code each file or row names.
