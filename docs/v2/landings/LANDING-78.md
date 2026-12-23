# Landing 78 — The Overview

23 Dec 2026 · base Landing 65 (`b3fa0d8a`, still open as a pull request) · target `v2/main` · branch
`v2/n-overview-reports` · by pull request. Lane O of the brief of 23 Dec 2026. Boards 40 to 45.

New decisions: V710 (who sees it), V711 (arranging), V712 (Today, Waits on me), V713 (the two calendars), V714 (the
funnel). It follows V1, V3, V11, V40, V238, V664, V670.

## What a person gets

1. **Overview**, second in the menu (first in More on a phone). At the top: the day, the department year and quarter,
   the appraisal year.
2. **Team** and **Me**. A Member has Me only. Team starts with Today, Waits on me, KPI pace, Tenders and Team load; Me
   with Today, My KPIs, Waits on me, My pipeline and My projects. Partnerships, Projects, Achievements, Finance and the
   department's figures are there, hidden, ready to be shown.
3. **Arrange**: order by arrows or by dragging, half or full width (on a wide screen), show or hide, rename in English
   and Arabic, how many rows. For oneself; an admin also for a role or for everyone. Reset goes back.
4. Each block's own menu hides it or changes its width in one press, with Undo.

## What an admin can change without code

| What                                                  | Where                                                                                       |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Who opens the Overview, who sees Team                 | Settings → People & access → Access (page level; permission "See the Overview's Team view") |
| The blocks everyone, or a role, starts with           | Overview → Arrange → Applies to                                                             |
| The first year offered                                | Settings → Targets → "The earliest year the Overview offers" (2024)                         |
| Stages, KPIs, targets, pace bands, projects' statuses | Where they are kept today; the Overview reads them                                          |

## Choices made without waiting for an answer

- **The Team view starts with the KPI block at half width**, as the board draws it; "Full" is one press.
- **The phone bar does not change**; the Overview is first in More.
- **Links to Pipeline and Projects** are not drawn until those pages are built (lane P). They appear by themselves then.
- **No due date on an appraisal step**: the app keeps none.
- **No Reports block yet**: it comes with Landing 79, with "Report to issue" in Waits on me.
- The Appraisal, Overview and Reports words in Arabic are a draft for the owner's reading.

## Database

`20261224120000_overview_blocks.sql`: a schema `overview` with one table, `overview.block` (an arrangement's rows), and
the read and write doors the page uses. `pipeline.overview(...)` is written again with one change: it asks for the Team
permission. `20261224120100_core_registry_sync.sql` is generated. Applying them changes no existing row except the
Member role's untouched starting level on this page (None → Own).

**Going back:** take the page away by setting Overview to None in Access; the tables harm nothing.

## Shared files touched (small edits, listed for the merge)

`supabase/registry.json` · `supabase/grants.expected` · `src/core/db/database.types.ts` · `messages/en.json` and
`messages/ar.json` (`pages.overview`, `cap.overview`, `setting.overview`, `errors.overview`, `activity.labels.overview`)
· `docs/v2/DECISIONS.md` (its end) · `src/ui/shell/nav.ts` and `src/core/registry/define-module.ts` (a page may keep
out of the phone bar) · `src/modules/my-day/screens/DayBanner.tsx` (an optional line above and below the day) ·
`supabase/tests/_harness/harness.sql` (the new schema's name). Regenerate the first three after a merge rather than
settling them by hand.

## Tests changed on purpose

| Test                                                  | Why                                                                                                                |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| the-menu-shows-a-page…, employee-view, shell, profile | Overview is built: it is in the menu, in More and a start page. Pipeline and Projects stay on the "not built" list |
| access (the start page a person may not open)         | The example was Overview for a Member, who may open it now; the example is Finance, closed to that person          |
| ACC-01                                                | The example of a page with no starting level for Member was Overview; it is Activity now                           |

## What was checked

- Database: 409 of 409 tests from zero, with two new ones (OVW-01 arranging, OVW-02 the figures); 9 sabotages, each
  caught.
- Unit: 2,119 of 2,119 in 272 files, with a new file for the periods and the arranging; 4 sabotages, each caught.
- Browser, on the real app and a local database: the five new specs (desktop and a 375 px phone, with 44 px targets) and
  the Arabic one; the older menu, access, profile and shell specs; 2 sabotages, each caught. The full browser suite runs
  on the pull request's own checks.
- Checks, types, lint and format.

Not checked: real use with real figures, and the Arabic words by an Arabic reader other than the builder.
