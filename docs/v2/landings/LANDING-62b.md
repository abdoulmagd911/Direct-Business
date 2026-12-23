# Landing 62b — the appraisal's data and scoring (V667)

The database half of the appraisal (screens come in 62c, the real 2025 template is loaded into the live database in 62d).

## What it adds
- A new `appraisal` schema: grade bands, points tables, templates and their nodes, cycles (a frozen copy of the template), corporate figures, one appraisal per person per cycle, per-person targets, and scores with a self and a manager column. All with row-level security and audit.
- One scoring formula (`appraisal.item_pct`, `appraisal.compute`) used for both columns, and `appraisal.grade_of`.
- Doors (all `api.appraisal_*`): grade bands, points table, template and node save, cycle open, corporate figures, start, step, score, acknowledge, lock, get, list, HR export.

## Verification
Local, 15 Dec 2026: types, lint, format, checks, generated types, registry all clean; unit 2,028; database 403/403 (APR-02 is new; NAMES-01 and ENT-01 satisfied: the three comment columns are named `self_closing_note`, `lead_closing_note`, `lead_comment`, and the eleven tables are registered as record types); three SQL sabotages proved red. End-to-end is untouched by this landing (database only). CI: see the PR.
