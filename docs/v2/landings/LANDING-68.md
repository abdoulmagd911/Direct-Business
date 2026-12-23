# Landing 68 — My day and Tasks behaviour

23 Dec 2026 · base `v2/h-landing-64-records-right` (Landing 64, on `04055fa`) · target `v2/main` · branch
`v2/h-landing-68-my-day-tasks` · by pull request, after Landing 64.

From the fix plan of 2 Dec (`egm-fix/FIX-PLAN-2026-12-02.md`): findings B1 to B6, B8, B9, B11 and the older R19, R20,
R21 and R23. It follows V685 (new, this landing), V661 and V514 (the four boxes are a sort a person may choose), V625
and Landing 33 (Hand over is the Responsible's, with a reason), V194 (a project brings its partner), V61 and V78
(saved views) and V97 (what can change is a setting).

## What each finding was on today's code, and what changes

| Finding | On Landing 64's head | What changes |
| --- | --- | --- |
| **B1** No untick on My day (blocks work) | **Still there.** A task finished today keeps its place, ticked (Landing 53) — and the tick was a picture. Once the toast's Undo had gone, a task ticked by mistake could not be put back from My day, nor from the Tasks list. | The tick of a done task is a control: it asks "Not done after all?", then the task is open again **in the status it held before it was finished** (the database reads it from the task's own history; the screen names no status), with Undo. It works wherever the tick is drawn: Today's three, The rest of today, the Tasks list. A cancelled task is not unticked: it carries a reason and is brought back from its own page. |
| **B2** The four boxes do not exist on My day (blocks work) | **Already there, and hard to find.** Do now · Plan it · Quick or hand off · Later are the other view of "The rest of today" since Landing 53, one small unnamed switch away — and the choice was kept in one browser, so a phone and a desk disagreed and a new browser forgot it. Nothing was rebuilt. | (1) The switch says what it does: **Group by** · By kind · By priority. (2) The choice is the **person's**: kept on their profile, the same on every device. (3) What someone who never chose sees is a **setting** — Settings › Work, "My day: how The rest of today opens for someone who has not chosen" — so the workspace can open on the four boxes for everyone by one click. |
| **B8** Task Edit lacks Responsible, Partner, Project and Helpers (blocks work) | **Still there.** Edit held Title, Due, Notes and Priority. The partner and the project could be changed nowhere on the screen at all (the database always allowed it). | Edit holds all of them. Partner and Project are saved with the form (a project brings its own partner; a partner picked by hand takes the task off its project; work with neither is internal). Responsible shows who it is, with **Hand over** beside it for the person who may (its own box, with the required reason — unchanged), or a picker when the task has nobody yet. Helpers is the page's own list. |
| **B11** No Assign control on achievements (blocks work) | **Still there.** "Give owner" was offered only on an achievement that had nobody; one given to the wrong person could not be moved from the screen, though the database lets a person with Full on KPIs do it. | **Assign** is in the ⋯ menu of every achievement for whoever has Full on KPIs. The box says **Responsible**, and does not offer the person who already holds it. |
| **B5** Saved-view chips missing on My work and Team (blocks work) | **Not reproduced.** By the code the bar is drawn on every tab, for every role, and the read behind it answers for a member, a manager and a viewer. One real gap: the page's own views (Starred, Need help, Mine) were drawn only after the saved ones had been read — on a slow or failed read the bar showed "All" alone. | The page's own views are drawn at once and stay when that read fails, beside the line that says so. Whether this was what the tester saw **cannot be told without the live site**. |
| **B3** "Done this week" lists tasks outside the shown week (wrong data) | **Still there**, by design of the list and wrong in its words: tasks finished in earlier weeks and never logged were drawn in the same list, under "Done this week". | They sit under their own heading, "Done before this week, not yet logged", below the week's. The note above them no longer says "this week". Nothing is hidden and no count changes. |
| **B4** "Enter a number" stays after a valid 500 (cosmetic) | **Still there**, in the weekly review's quick log: a number refused on Save (0, or above the limit) left its error on until the form was closed. | The error leaves as soon as the number is changed. |
| **B6** The rename-view box stays open after Save (cosmetic) | **Still there for one case, which fits the report.** The screen offers Rename to an admin on every shared view; the database refused an admin who is not the view's owner, so the box stayed open (with a refusal that fades). For a view's own owner the box closes. | An admin may rename a shared view that is not theirs, as an admin already removes one. The view keeps its owner. Anyone else is refused as before; nobody changes another person's private view. |
| **B9** The ⋯ menu says "Hand over", not "Delegate" (cosmetic) | **As decided.** "Delegate" became **Hand over** on the owner's decision of 22 Nov (Landing 33, B3). The tester's list was older than that decision. | Nothing. One wording followed the same rule: the picker's name "Change owner" now reads "Change Responsible". |
| **R19** An empty option in the Start page picker may crash it (a guess) | **Not a fault on today's code.** The picker library the app is pinned to accepts it; a unit test draws it and a browser test presses it. Giving the option a named value was tried and taken back: it blanks the picker on the page's first paint (F-B5-11). | Nothing. If the picker library is ever upgraded, this is the first place to look. |
| **R20** A logged row stays in the weekly "not logged" list until reload | **Already fixed.** The list is drawn from what the page read, and the page reads again after every Log, "Not an achievement" and "Later". | Nothing. |
| **R21** The quick-log form closes and loses its text when the save is refused | **Already fixed** (`WeeklyReview.tsx`: the form closes only when the save went through). | Nothing. |
| **R23** Chips filter only the first 200 tasks | **Already fixed** on 13 Nov: the list's read answers the chips itself (`TSK-07`). | Nothing. |

## Decisions taken (please confirm or overrule)

1. **An unticked task goes back to the status it held**, not to a fixed one. If that status is no longer in use, the
   list's default open status takes it.
2. **Unticking asks first** ("Not done after all?"), as ticking does. Action items that Done closed stay closed (the
   toast's Undo, right after the tick, still brings them back with the task).
3. **A person's own choice of view wins over the workspace's setting.** The setting ships as "By kind", as today.
4. **In Edit, Hand over and Helpers save the moment they are used**, exactly as on the page; Save is for the rest.
   Hand over keeps its own box because a reason is required (Landing 33).
5. **An admin renames a shared view; never anyone's private view.**
6. **The Arabic words are drafts** for the Arabization pass: «إلغاء إنجاز», «لم تُنجَز بعد؟», «إعادة فتح», «أُعيد فتح …»,
   «إسناد», «إسناد الإنجاز», «أُنجز قبل هذا الأسبوع ولم يُسجَّل بعد», «حسب الأولوية (المربعات الأربعة)», and the
   setting's name.

## Needs the owner's decision

- **Should the workspace open My day on the four boxes for everyone?** It is now one click (Settings › Work).
  Recommendation: leave "By kind" (the boards the owner approved on 25 Nov); each person switches for themselves.
- **Achievements still say "Owner"** on their page, list and filters (one word, used in many places of the KPI
  screens). Recommendation: change it to "Responsible" in the wording pass with the KPI screens' builder; this landing
  changed only the Assign box.
- **B5 on live:** open Tasks as a TEST member and as a TEST manager and say which chips are missing, if any still are.

## Database — forward-only

Migration `20261223120000_my_day_untick_view_choice_and_a_shared_views_name.sql`:

- One new column, `core.person_profile.my_day_view` (empty, "kind" or "priority"). No row changes.
- New doors `api.task_reopen(p_id)` and `api.my_day_view_set(p_view)`, with their workers `work.task_reopen` and
  `my.my_day_view_set`, for signed-in people; and `my.rest_view`, internal. `supabase/grants.expected` gains the four
  grants; `src/core/db/database.types.ts` gains the two doors — **written by hand** in the generator's own form (the
  generator needs the Supabase stack); GitHub's check compares it.
- `my.my_day` (one key added, `rest_view`) and `core.view_save` (one rule changed): the statements the database held,
  word for word, with only the marked lines changed. No signature or grant changes.

Migration `20261223120100_core_registry_sync.sql` (written by `pnpm registry:sync`): the new setting
`my_day.rest_view` (Settings › Work), registered in `src/modules/my-day/module.ts`; `supabase/registry.json` gains it.

> **For whoever merges this after another lane:** a registry sync migration lists every setting the tree knew when
> it was written and switches off any other. Finance's lane adds `finance.entry_negative_amounts` in its own sync
> (`20261223010100`); this branch's sync, stamped later, does not know it. When this branch is brought level with a
> `v2/main` that holds Finance's, **delete this branch's `20261223120100_core_registry_sync.sql`, take `v2/main`'s
> `registry.json`, and run `pnpm registry:sync` again** — it writes a sync that knows both. The branch is not merged
> yet, so replacing its own unmerged sync file is not editing a migration that has run anywhere. `REG-01` fails
> loudly if this step is missed.

## Tests

- **Database** — `TSK-08` (the untick: the status before, the default when there is none, one Undo, who may, what is
  refused), `REST-01` (the person's choice, the setting, whose it is, a changed choice undone), `VIEW-02` (an admin
  renames a shared view; a colleague and a private view are refused). Seven sabotages:
  `a-reopened-task-always-starts-again`, `any-task-is-reopened`, `anyone-reopens-a-task`,
  `the-rest-of-today-forgets-the-persons-choice`, `the-rest-of-today-ignores-the-setting`,
  `an-admin-cannot-rename-a-shared-view`, `anyone-renames-anyones-view`.
- **Unit** — `landing-68-my-day-and-tasks-behave` (15 tests, English and Arabic). Sabotages:
  `tests/sabotage/landing-68.mjs` (13). Two tests of Landing 53 follow the new rules (a done row now has one button,
  its untick; the browser keeps a choice only until it is saved), and its two sabotages that planted
  `initialView="kind"` now plant the new line.
- **Browser** — `tests/e2e/landing-68-my-day-and-tasks.spec.ts` (three tests; the untick at 1280 and 375 px, the
  choice read again in a fresh 375 px browser), sabotages `tests/sabotage/landing-68-e2e.mjs` (3).

## Simplicity gate (V633)

No new page, no new menu entry. My day: no new control — the switch that was there gained its name. A done row: its
tick became a control (it was a picture). Task Edit: four more fields, all of which were already on the page. An
achievement's ⋯ menu: Assign, for a person with Full on KPIs. Settings › Work: one more setting. Phone: the untick is
the same 44 px tap as the tick; the switch and its name sit in a row that wraps (not seen on a phone here — see Verification).

## Files

`v2/supabase/migrations/20261223120000_…sql`, `20261223120100_core_registry_sync.sql`, `v2/supabase/registry.json`,
`v2/supabase/grants.expected`, `v2/src/core/db/database.types.ts`; `v2/src/modules/my-day/module.ts`, `logic.ts`,
`types.ts`, `screens/MyDay.tsx`, `screens/TodayBlock.tsx`; `v2/src/core/prefs/rest-view.ts`;
`v2/src/modules/tasks/rules.ts`, `screens/StatusControl.tsx`, `screens/TaskRecord.tsx`;
`v2/src/modules/weekly-review/screens/WeeklyReview.tsx`; `v2/src/core/views/useSavedViews.ts`,
`v2/src/ui/SavedViewsBar.tsx`; `v2/src/modules/perf/screens/AchievementRecord.tsx` (Assign only);
`v2/messages/en.json`, `ar.json`; the tests above; `docs/v2/DECISIONS.md` (V685) and this note.

## Verification (the builder's machine — a cloud container, plain Postgres 16, made-up data)

| Check | Result |
| --- | --- |
| Base is Landing 64's head, itself on `v2/main` (`04055fa`) | yes |
| `pnpm typecheck` · `pnpm lint` · `pnpm format:check` · `pnpm checks` | exit 0 · exit 0 · exit 0 · 19 green |
| Unit tests (`pnpm test`) | 2,049 passed, 0 failed (269 files; Landing 64's 2,034 + 15) |
| SQL suite, a fresh database from zero (325 migrations), plain Postgres 16 | 409 passed, 0 failed (Landing 64's 406 + `TSK-08`, `REST-01`, `VIEW-02`) |
| `GRANTS-01` to `05` and `REG-01` (the grants snapshot and the registry against the database) | green, inside the suite above |
| Sabotage — unit, check and lint: every one these two landings could have broken since `v2/main`, the 20 new ones among them | 424 sabotages, 427 target runs, all red as they must be |
| Sabotage — SQL: the 7 new ones (and Landing 64's 6) | all red as they must be |
| Browser test and its 3 sabotages | **written, not run here** — they need the Supabase stack. The automatic checks on GitHub run them. |
| `database.types.ts` against the generator | **not run here** (the generator needs the stack): the two doors were added by hand in the generator's form. GitHub's "types match the migrations" check decides. |
| The SQL suite on the Supabase stack, Supabase's advisors, the whole browser suite | **not run here** — GitHub runs them. |
| Seen on a screen, at desk or phone width | **no** — no browser was run here; the phone and right-to-left look is unchecked until the browser tests and Rocky's walk. |

## Live checks, after it is live — for Rocky (TEST users and TEST data only)

1. My day as a TEST member: tick a task in Today's three, confirm Done. Press its tick again, confirm Reopen: the row
   is open again, and the task's page shows the status it had before.
2. My day → "The rest of today": the switch reads "Group by · By kind · By priority". Press By priority: Do now · Plan
   it · Quick or hand off · Later. Sign in as the same person on a phone: it opens on the four boxes.
3. Settings › Work as the admin: "My day: how The rest of today opens…" is there, with By kind chosen.
4. A TEST task → Edit: Partner, Project, Responsible (with Hand over) and Helpers are there. Choose a partner, Save:
   the task's page shows it; Undo takes it off.
5. A TEST achievement as someone with Full on KPIs → ⋯ → Assign → pick a person: the page shows them.
6. My day → Weekly review: a task finished in an earlier week and not logged is under "Done before this week, not yet
   logged", not under "Done this week".
7. Tasks as the admin: rename a shared view a TEST user made. The box closes and the chip has the new name.
