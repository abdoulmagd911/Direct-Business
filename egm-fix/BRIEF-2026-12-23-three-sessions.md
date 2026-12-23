# Brief for the three building sessions — 23 Dec 2026

From Abdurrahman, through the master session (the chat "Commercial workspace salvage"). Each session reads this file, does
**only its own lane**, and stops for a question only when a wrong guess would cost real work: otherwise take the
recommended choice and write it in the landing note.

## The lanes

| Lane | Your branch (already on GitHub) | Build, one landing at a time | Design boards | Decisions | Migration stamps |
|---|---|---|---|---|---|
| **V** Vision and Career | `v2/l-vision-career` | Landing 74 Vision board, then 75 Career view | 22–24, then 25–26 | V672–V679 | 20261224010000–059999 |
| **P** Pipeline and Projects | `v2/m-pipeline-projects` | Landing 76 Pipeline with the funnel, then 77 Projects that open | 27–33, then 34–39 | V700–V709 | 20261224060000–119999 |
| **O** Overview and Reports | `v2/n-overview-reports` | Landing 78 Overview, then 79 numbered reports (monthly, quarterly) | 40–45, then 46–52 | V710–V719 | 20261224120000–179999 |

Your base is Landing 65 (pull request #427), which holds main plus Landings 62c, 62d, 62e and 65. Your first landing goes on the
branch above; your second on a new branch stacked on it (same prefix, for example `v2/m-landing-77-projects`).

**Boards:** Claude Design canvas "Commercial Workspace · Session 2", https://claude.ai/artifact/3R6QbRKf8j56F47arapAYp
(files `project/<name>.dc.html`; the index is `project/canvas.json`). Read them with your artifact tools, never change them. If you
cannot open them, say so in your first report and go on from this brief and the existing screens.

**What already exists:** the Pipeline, Projects and Overview pages are placeholders ("being built"), but their database side is
there (`api.pipeline_board`, `pipeline_card`, `pipeline_move`, `pipeline_remove`, `api.projects`, `project`, `project_save`,
`project_health_set`, `projects_remove`, `api.overview`). Read it first and reuse it. Reports has a monthly summary to keep. A
first untested draft of the Vision board's read is `egm-fix/wip/20261223040000_perf_vision_board.sql.draft` on the notes branch.

## The owner's rules

1. **Nothing is hard-coded.** Every stage, column, list, label, period, weight, band, section, block, number and who-sees-what is
   added, renamed, reordered, hidden and removed by clicks, on phone and web, by an admin. Starting values are settings.
2. Two calendars: department KPIs January to December with a target per quarter; the appraisal and personal KPIs 1 April to
   31 March. Any year from 2024 opens; 2027 starts in days.
3. Test data only, made up. The repository is **public**: no real company, person, email, phone, figure, password or key.
4. Say "Partner" for a company and "Responsible" for the person in charge. English and Arabic keys stay in step; Arabic is a draft.
5. It must not look machine-made: follow the boards and the existing components, one clear action per screen, short pages, no filler
   text, no decoration without a job. A busy commercial team uses it on a phone: 375 px, 44 px tap targets, nothing scrolling sideways.
6. Outside pieces: the existing shadcn base stays. If a hard part needs one (board drag, data table, filters), prefer a free MIT
   piece from Dice UI, copied in and restyled, after your own check of its licence, right-to-left behaviour and keyboard use. No
   paid pieces, no wholesale library, no new dependency without saying why in the note.
7. Who sees a page is an access setting with a safe start. Vision board: everyone in the department may view. Career view: the
   person, their manager and admins. Pipeline and Projects: a member sees the ones they are on. Overview: everyone, own data.

## How to work

- Read `docs/v2/START-HERE.md`, the end of `docs/v2/DECISIONS.md` and the house rules first. The root `CLAUDE.md` describes the OLD
  app; for v2 the files under `docs/v2` win.
- **Never push to `v2/main`, never merge, never touch another lane's branch.** Push your own branch, open a pull request into
  `v2/main` when a landing is ready; the master merges. Nobody writes to the hosted database.
- One landing = one branch = one pull request, with its decision, landing note (`docs/v2/landings/LANDING-7x.md`), database tests,
  unit tests, browser spec (desktop, phone, Arabic) and a deliberate break for each new rule. Never weaken or skip a test.
- Shared files clash (`registry.json`, `grants.expected`, `messages/en.json`, `messages/ar.json`, `database.types.ts`, the end of
  `DECISIONS.md`, the side menu): keep your edits there small and list them in the pull request.
- The machine restarts without warning: commit and push your branch after every coherent step.
- Spend carefully: the account's usage limit is shared by all sessions. No subagents for small things, no long test loops; run the
  whole browser suite once per landing, on GitHub's checks.
- Never spend money, never touch the Direct ticket system, never delete data. A guard's refusal is an answer: report it.

## Report

After each landing, and when stuck: at most 5 lines in your own chat, saying what is built, what was checked with counts, what was
not, and any question with your recommendation. The master reads it.
