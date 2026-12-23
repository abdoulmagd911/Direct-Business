# Landing 92 — Achievements linked to KPIs and invoices

24 Dec 2026 · branch `v2/c-landing-92-achievement-links`, from `v2/c-landings-87-91-joined` at 8ebc3c04 · decisions V591
to V594 · tracker rows 79 and 70.

| Before                                                | Now                                                                              |
| ----------------------------------------------------- | -------------------------------------------------------------------------------- |
| Every dated achievement counted in its KPI            | One can be taken out, with a reason, and counted again                           |
| Nothing said how much an achievement mattered         | It has an impact level, from a list in Settings › Targets                        |
| An invoice could only be typed as a loose reference   | It is linked by its number, and shows its Revenue to people with Finance         |
| Finance listed the achievements, with no link between | The list carries the invoice numbers, an invoice lists its achievements          |
| A KPI said nothing about the money behind it          | KPI pace shows the Revenue of the linked invoices beside it, never in its actual |

Menus: none added. Pages: none added. In the Edit achievement form: Impact, and Counts for KPI with its reason; in Log
achievement: Impact only. On the Evidence tab, for people with Finance: Invoices.

## Good to know

- Three migrations: `20261225120000`, `20261225121000` and a registry sync `20261225121100`. If another registry change
  joins first, run `pnpm registry:sync` again so that the sync stays last.
- New tables: `perf.achievement_invoice` (wiped by the go-live reset) and `perf.impact_level` (kept). Both are in
  `scripts/ops/reset-scope.json`.
- Row 70 had no written scope. What was built is the simplest reading that keeps V505; a KPI whose result **is** a Finance
  figure is not built.
- An achievement and its invoice may belong to different organisations: agencies and merged clients make that normal, so it
  is not refused. The search shows the customer's name beside the number.
- The achievements list behind a KPI also shows the ones that do not count, marked "Not in KPIs".

## How it is proven

Database: ACH-17 and ACH-18 (7 deliberate breaks). Without a browser: `landing-92-achievements-kpis-and-invoices` (4
breaks). In a browser: `landing-92-achievement-invoices`, wide and at phone width.
