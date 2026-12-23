# Handoff — Commercial Workspace build (this session, 23 Dec 2026)

Written for the session that takes over. Longer detail: `egm-fix/STATE-2026-12-22.md` on this branch.

## 1. Read this first

- **GitHub came back at the very end** (about 06:55 UTC, 23 Dec): this notes branch pushed. **Only this branch was
  pushed**, as asked. The six code branches of section 2 and the Vision board branch are **not on GitHub**.
- The code is **saved in this session's machine only**, plus a safety copy in the owner's Google Drive, folder
  **"Commercial Workspace — safety copies of unpushed work"**. Newest file there:
  "2026-12-23 after Landing 65 — docs, 62c, 62d, 62e, 65, bell test (git bundle).bundle".
  To restore in a fresh copy of the repo: fetch `v2/main`, then `git fetch <bundle> 'refs/heads/*:refs/heads/*'`.
  The bundle does not hold this notes branch or the Vision board draft (section 3).
- Nothing was changed on the live site or the live database in this stretch (one read-only look at the audit log).

## 2. Done — built, checked locally, waiting to be pushed (in this order, one at a time)

| # | Branch | Commit | What |
|---|---|---|---|
| 1 | `v2/c-test-bell-axe-waits-for-the-fade` | 6b794c3d | test fix for the bell panel; its own PR, push first |
| 2 | `v2/c-docs-state-22dec` | 2c4708e8 | docs: Where things stand brought up to date |
| 3 | `v2/c-landing-62c-appraisal-screens` | 6815aaf2 | Landing 62c (V668) appraisal screens |
| 4 | `v2/c-landing-62d-appraisal-setup` | 06fd2de0 | Landing 62d (V669) appraisal set-up by clicks |
| 5 | `v2/c-landing-62e-department-kpis` | 02b36d5c | Landing 62e (V670) department KPIs by clicks |
| 6 | `v2/c-landing-65-who-may-write` | 9b4093c5 | Landing 65 (V671) who may write |

Each is stacked on the one before; merge `v2/main` into each before its push. Local checks for Landing 65:
database tests 407 passed; type, lint, format and structure checks clean; 10 sabotages proved red; its own
browser spec 2 of 2.

## 3. Open

- **Landing 65's full browser run did not finish**: the machine restarted at test 228 of 648, with 0 failures up to
  there. Run it again before pushing 65 (after a restart: start Postgres and Docker, then `supabase db reset --local`
  from that branch's `v2/`, then a full run with a fresh build — never `--no-build` after a sabotage run).
- **Vision board (Landing 74, planned decision V672)** — only begun. Branch `v2/c-landing-74-vision-board`
  (on top of 9b4093c5) holds one WIP commit: a first draft of the single read `perf.vision_board()`. It has **not been
  run or tested**. A copy is on this branch at `egm-fix/wip/20261223040000_perf_vision_board.sql.draft`.
  Still to build: the page registration (page key `vision`, levels none/view, so an admin sets who sees it), the two
  settings (`vision.blocks`, `vision.rows`), the screen for PC and phone in English and Arabic (boards 22 to 24 on the
  Session 2 canvas), database test, unit test, browser spec, sabotages, the decision and the landing note.
- After each landing reaches live: the live check as TEST users (made-up names, every button on PC and phone, count
  reported) and the note of at most 5 lines. Owed for 62c, 62d, 62e and 65 once they are live.
- Questions parked for the owner: KPIs of other kinds (percent, lower-is-better) as a later landing; whether a
  partner's owner at View may comment; whether an appraisal item should be tied to an achievement category.

## 4. Next step

1. Get the six branches of section 2 onto GitHub: either the owner tells this (old) session to push them, which is
   the short way while its machine still exists, or the new session restores them from the Drive bundle. Then one PR
   each into `v2/main`, in order, merging each when its checks are green.
2. Finish the Vision board, then the Career view (boards 25 to 26; private to the person, their manager and admins
   by default, who sees it as a setting), then Pipeline with the funnel, Projects that open, Overview, and the
   numbered monthly and quarterly reports.

## 5. Rules that carry over

- The owner's order of 23 Dec: do **not** build fix landings 63, 64, 66, 67, 68, 69 (other lanes hold them). Numbers
  held by them: decisions V680, V681, V684 to V687; migration stamps of 23 Dec 01:00–02:00, 06:00, 09:00, 11:00–15:00.
- Nothing hard-coded: every number, list, label, period and who-sees-what is a setting an admin changes by clicks.
  Real KPI and appraisal details are typed on the live site by hand, never put in the code. The repo is public.
- One landing per branch, one commit, one push. Never loosen or skip a test. Never delete data, never spend money,
  never touch the Direct ticket system. A guard refusal is an answer: report it.
- Do not merge `v2/a-task-row-backfill-fields` as it is.
- TEST login passwords are kept only in this session's machine, never in the repo or chat; a new session asks the
  owner for them.
