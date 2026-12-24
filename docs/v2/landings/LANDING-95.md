# Landing 95 — Past achievements are pasted on Achievements

24 Dec 2026 · base `v2/c-next-joined-after-445` (`04171eeb`) · target `v2/main` · branch
`v2/c-landing-95-paste-past-achievements` · tracker row 80 · decision V780.

## What changes

1. **Add past work** on the Achievements list and in its empty state, for whoever may log an achievement. It opens
   `/kpis/achievements/past`: the Past work grid Tasks already has, in its achievements mode, with Value (SAR).
2. The categories follow the report's year. A year without a plan says so; an admin opens it there.
3. A pasted organisation is looked up by the database among all of them, suppliers included.
4. A refused paste names the line of the sheet. A row like an earlier achievement is named after the save.
5. After the review: a KPI typed each month is not offered as a category; the categories are those of the report chosen
   last, whichever year answers last; a read that fails says so and offers to try again, never "no plan".
6. The grid's words moved to `src/ui/grid/words.ts`, shared by both screens. Tasks reads and works as before.

## Database

One migration, `20261225190000_partner_names_matched_for_a_paste.sql`: `partner.names_match` and its door
`api.partner_names_match`. No table, no setting, no registry sync, so the reset list does not change.

## Tests

`MATCH-02`, `tests/unit/achievements/landing-95-…`, `tests/e2e/landing-95-….alone.spec.ts` (PC, phone, Arabic), and ten
deliberate breaks.

## Not here

- Tasks still looks organisations up among the first 500 partners. The same door would serve it.
- An organisation that is not in the app yet is refused with its row: load the organisations first.
- The report and the columns picked are not remembered for the next visit, as on Tasks.
