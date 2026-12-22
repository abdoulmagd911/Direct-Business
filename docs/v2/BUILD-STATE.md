# Build state — changes made to the live workspace outside a landing

One entry per change, newest first: what was changed, on which records, why, and how to put it back.
Landings (code and database structure) are in `docs/v2/landings/`; this file is for data corrections on live.

## 2026-12-22 — Record: the TEST Claude logins, the live changes of Landing 60's check, and the Landing 61 check

A record only — nothing here was deleted or put back. Asked for by the owner on 22 Dec ("record … delete nothing").

**1. Three test logins made on live on 15 Dec 2026** (the owner's yes of 15 Dec: "create a dedicated test login on
live and run the signed-in round as Admin, Member, Viewer"). Each is a `core.person` marked `is_test`, with one
`core.person_email`, one `core.person_auth` and one `auth.users` row; made in the database directly (no screen makes a
sign-in for a made-up address). Their passwords are in no file of this repository and no chat.

| Name | Role | Address | Person id |
|---|---|---|---|
| TEST Claude Admin | admin | test.claude-admin@example.test | 9a22e200-0217-43fb-baa4-3c567b14ccc3 |
| TEST Claude Member | member | test.claude-member@example.test | 894035a3-9679-43d0-94f3-b98270ebfa1d |
| TEST Claude Viewer | viewer | test.claude-viewer@example.test | b532dff3-112d-440e-9970-b2455f3f0504 |

All three are in the Commercial department, with no manager. **To retire them (not done):** Settings → Organization →
the person → Mark as left, or set `can_sign_in` off on their `core.person_auth` row; the go-live wipe removes them
with the rest of the test data (`GO-LIVE-RUNBOOK.md`).

**2. Plan activations on 15 Dec 2026** (through the live screen Settings → Targets, as TEST Claude Admin — the step
Landing 60 needs after it lands: only a plan in force counts in KPI pace, V664):

| Plan | Before | Now | To put back |
|---|---|---|---|
| Commercial 2026 (`8ffde035-…`) | draft | **active** (in force) | no button moves a plan back to draft (V664: draft → active → closed → active); leave it |
| TEST Department 8 Nov 2026 (`c74f8ec5-…`) | draft | **active** — moved draft → active → closed → active while checking the buttons | same |

Commercial 2025 and 2024 and TEST Department 2024 are still draft and were not touched.

**3. Responsible on one KPI, set and cleared on 15 Dec 2026** (Commercial 2026, first KPI row): set to TEST Claude
Member, then back to "Not set" a second later. One `perf.kpi_responsible` row is left in the bin with reason
"cleared" (`af08e283-…`); the KPI has no Responsible now, as before.

**4. The Landing 61 check on 22 Dec 2026** (the owner's order of 22 Dec: test data only):

- TEST Claude Member was put on the existing team "TEST Commercial team" (Settings → Organization, as TEST Claude
  Admin). Before: no team. Why: the app offers "Turn into → Task" only to someone who has a team to work in.
  To put back: the same screen, Team → "No team".
- One idea captured on My day as TEST Claude Member: "TEST idea for Landing 61 live check 22 Dec"
  (`my.note` 1c681817-…, private to its author), then turned into a task from the idea's own page:
  **TSK-2026-0212**, Not started, no partner.
- Result (desktop 1440 px and phone 390 px): the task's header shows the chip "From idea · TEST idea for Landing 61
  live check 22 Dec"; pressing it opens the idea's page. 4 of 4 steps checked (capture, turn into task, chip on the
  task, chip opens the idea), on both widths.

**What is still open on live from these checks:** the two plans stay active (wanted); the three logins stay; the
TEST Member stays on the TEST team; the TEST idea and its task TSK-2026-0212 stay.

## 2026-11-25 — Finance checks: the 30 TEST standalone invoices of 2025 (38 failing → 0)

**Where:** live database (project `kimadjvaxgiqzjaukuqg`), table `finance.tax_invoice` only — the same correction
as the 2026 half below, on the other half of the same seed.

**What these invoices are (checked first, read-only):** refs 9000000101–9000000130: written in the same instant
(20 Nov 2026 03:50:48 UTC) by "System", for "TEST Seed Company" partners made in that instant, suppliers "TEST
Supplier 1–5" — the 2025 half of `egm-test/seed-test-dataset-2026-11-19.sql`. TEST data.

**Change 1 — DPIN total corrected (22 rows; total − approved expenses, read from live):**

| Invoice ref | Invoice total | Approved expenses | Old DPIN total | New DPIN total |
|---|---|---|---|---|
| 9000000101, 0102, 0104, 0106, 0107, 0109, 0111, 0112, 0114, 0115 (10) | 2,000 | 1,200 | 2,000 | 800 |
| 9000000116, 0117, 0119, 0121, 0122, 0124, 0125, 0126, 0127, 0128, 0129, 0130 (12) | 4,000 | 2,400 | 4,000 | 1,600 |

**Change 2 — DPIN withdrawn (8 rows; in the bin, not erased — no approved expenses, cost not Ready):**

| Invoice ref | Invoice total | Status | Old DPIN total | New |
|---|---|---|---|---|
| 9000000103, 0108, 0113 | 2,000 | Fully Paid | 2,000 | no DPIN |
| 9000000105 | 2,000 | Pending | 2,000 | no DPIN |
| 9000000110 | 2,000 | Draft | 2,000 | no DPIN |
| 9000000118, 0123 | 4,000 | Fully Paid | 4,000 | no DPIN |
| 9000000120 | 4,000 | Pending | 4,000 | no DPIN |

**Proof (rolled-back trial run first, then the real change):**

| | Before | After |
|---|---|---|
| Checks failing, 2025 | 38 | 0 |
| Checks failing, all years | 38 | 0 |
| Counted units / Revenue / Cost / Profit, all years | 135 / 515,350 / 254,450 / 260,900 | identical |
| Provisional units | 25 | 25 |
| DPINs left on the 60 seeded standalone invoices | 53 | 45 (the 45 costed ones) |

**To put it back:** as for the 2026 half — `total_sar` back to the invoice total on the 22 rows; clear `deleted_at`
/ `delete_reason` on the 8 rows whose `delete_reason` starts "TEST seed of 20 Nov".

**The seed itself** is corrected in its own PR (#405): a DPIN only on the 45 costed invoices, at total minus cost,
and the seed refuses to finish if any Finance check fails on what it made. Until that PR is merged, the file on
`v2/main` still writes the old values.

## 2026-11-25 — Finance checks: the 30 TEST standalone invoices of 2026 (37 failing → 0)

**Where:** live database (project `kimadjvaxgiqzjaukuqg`), table `finance.tax_invoice` only. No invoice, expense
line, receipt or partner was touched.

**What these invoices are (checked first, read-only):** refs 9000000131–9000000160 are TEST data. All 30, their
DPIN rows and their 23 expense lines were written in one instant (20 Nov 2026 03:50:48 UTC) by "System", for the
partners "TEST Seed Company 01–30" (DK-P-0054…0083, made in the same instant), with suppliers "TEST Supplier 1–5".
They are the 2026 half of the 60 standalone invoices made by `egm-test/seed-test-dataset-2026-11-19.sql`. No real
import, no real partner, no real person.

**Why the checks failed:** the seed gave every standalone invoice a DPIN whose total was the whole invoice total
(line 795 of the seed). The check `dpin_differs` expects DPIN total = invoice total − approved expenses. For the 7
invoices the seed left without expenses on purpose ("cost not known yet", or not paid) the checks
`expenses_missing` and `dpin_before_ready` say a DPIN must not exist yet: no DPIN amount passes them.

**Change 1 — DPIN total corrected (23 rows; total − approved expenses, read from live, not typed):**

| Invoice ref | Invoice total | Approved expenses | Old DPIN total | New DPIN total |
|---|---|---|---|---|
| 9000000131, 0132, 0134, 0136, 0137, 0139, 0141, 0142, 0143, 0144, 0145 (11) | 6,000 | 3,600 | 6,000 | 2,400 |
| 9000000146, 0147, 0149, 0151, 0152, 0154, 0155, 0156, 0157, 0158, 0159, 0160 (12) | 8,000 | 4,800 | 8,000 | 3,200 |

**Change 2 — DPIN withdrawn (7 rows; put in the bin, not erased — `deleted_at` set, reason written on the row):**

| Invoice ref | Invoice total | Status | Approved expenses | Old DPIN total | New |
|---|---|---|---|---|---|
| 9000000133 | 6,000 | Fully Paid | none | 6,000 | no DPIN |
| 9000000135 | 6,000 | Pending | none | 6,000 | no DPIN |
| 9000000138 | 6,000 | Fully Paid | none | 6,000 | no DPIN |
| 9000000140 | 6,000 | Draft | none | 6,000 | no DPIN |
| 9000000148 | 8,000 | Fully Paid | none | 8,000 | no DPIN |
| 9000000150 | 8,000 | Pending | none | 8,000 | no DPIN |
| 9000000153 | 8,000 | Fully Paid | none | 8,000 | no DPIN |

The workspace has no screen that withdraws a DPIN, so this was done in the database directly; the audit trigger on
the table recorded each row.

**Proof (same count the Finance page's "Needs attention" box uses, `finance.health` → `checks_failed`):**

| | Before | After |
|---|---|---|
| Checks failing, 2026 | 37 | 0 |
| Checks failing, all years | 75 | 38 (all on the 2025 twins, refs 9000000101–0130 — corrected next, see the entry above) |
| Counted units / Revenue / Cost / Profit, all years | 135 / 515,350 / 254,450 / 260,900 | identical |
| Provisional units | 25 | 25 |

A rolled-back trial run was made first; the only thing that moved in the money rows was the DPIN label of the 7.
The live page itself was not opened: it needs a sign-in this session does not hold.

**To put it back:** set `total_sar` back to the invoice total on the 23 rows, and clear `deleted_at` /
`delete_reason` on the 7 rows whose `delete_reason` starts "TEST seed of 20 Nov". The seed file is
corrected in PR #405 (see the entry above).
