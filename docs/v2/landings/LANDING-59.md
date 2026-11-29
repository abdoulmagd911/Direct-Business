# Landing 59 — Achievements says how they get here

29 Nov 2026 · base `ef217e79` (Landing 58 and its follow-up) · target `v2/main` · branch
`v2/c-landing-59-achievements-wording` · by pull request.

Approved by the owner: the order of 27 Nov ("build Tasks first, then Finance tabs, then Achievements wording, as
separate landings, one at a time"), started on 29 Nov after Landing 58 was confirmed live as Admin. It answers item 3 of
the review of 26 Nov: "Achievements — I do not see any achievements." Words on the list only: **no read, rule, access or
database change** — what each person may see is still the database's call.

Not in this landing, as asked: whether finishing a task logs an achievement by itself (not decided), and Arabic (not
decided). The list says how it works today; if the owner decides otherwise, that one line changes with it.

## What changes on `/kpis/achievements`

1. **An empty list says how an achievement gets here.** Under "No achievements yet", a short block, **How an
   achievement gets here**:
   - a person logs it with **Log achievement**, at the top of the page;
   - or opens a done task and picks **Log achievement** from its ⋯ menu;
   - work from before the app went live is added in **Tasks → Past work** (a link);
   - finishing a task does not log an achievement by itself.

   It shows only on a list that is truly empty — not over rows, and not when a filter emptied it (that keeps "No
   achievements match these filters" and Clear filters).

2. **A reader who cannot log is told what it takes**: "You can read achievements here; logging one needs Own or Full on
   Achievements in People & access." A reader who can log does not see the line.
3. **The filters that narrow the list are named in words**, over the list, empty or not: "Showing only: Awards · Mine ·
   September 2026 · Added later · Past work · Needs owner" — only the ones that are on. The sort filters nothing out, so
   it is not named.
4. **A device switched into a TEST person says so**: "You are switched into TEST Member: this list is what TEST Member
   may see." Signed in as oneself, nothing is shown.

## Decisions taken (please confirm or overrule)

1. **The empty block states today's rule** — finishing a task does not log an achievement by itself. It describes the
   app as it is; it decides nothing.
2. **The filters line shows over a list with rows too**, not only when empty, so a short list says why it is short.
3. **Arabic words are drafts**, written for this landing (please review with the rest of the Arabic): «كيف يصل الإنجاز
   إلى هنا», «يسجّله شخص بزر «تسجيل إنجاز» أعلى هذه الصفحة.», «أو يفتح مهمة منجزة ويختار «تسجيل إنجاز» من قائمة ⋯
   فيها.», «العمل السابق لتشغيل التطبيق يُضاف في», «المهام ← أعمال سابقة», «إنهاء مهمة لا يسجّل إنجازًا من تلقاء
   نفسه.», «المعروض فقط: …», «أنت داخل حساب …: هذه القائمة هي ما يحق لـ… رؤيته.», and the read-only line.

## Files

- `src/modules/perf/screens/AchievementList.tsx` — the How block, the filters line, the switched-into line.
- `src/modules/perf/types.ts` — `viewingAsName`, the TEST person's name while switched.
- `src/app/(app)/kpis/achievements/page.tsx` — passes that name.
- `messages/en.json`, `messages/ar.json` — the new words.
- Tests: `tests/unit/achievements/landing-59-an-empty-list-says-how-achievements-get-here.test.tsx` (9).
- Sabotages: `tests/sabotage/landing-59.mjs` (8), each turning that test red.

## Verification

- Full local checks, from `ef217e79`: types, lint, format, checks, generated types and registry all clean; unit
  2004/2004; db 399/399; end-to-end 629 passed, 0 failed.
- Sabotages: the 8 new ones each turn the new test red; the whole unit, check and lint battery: 910 sabotages, 0
  failures.
- CI: the pull request's run, 13 jobs.
