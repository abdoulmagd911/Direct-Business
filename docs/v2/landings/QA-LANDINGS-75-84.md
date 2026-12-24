# QA of Landings 75 to 84 in a real browser (23 Dec 2026)

Built on the head of PR 443 (`2cd624d0`, which holds Landings 75 to 85). Merge after it. No migration, no new decision:
the fixes follow V40 (digits 0 to 9) and the rule that nothing runs off a 375 px screen.

**Looked at.** 27 pages as Admin, Member and Viewer, in English and Arabic, at 1440 and 375 px (324 screens), on the
local stack with made-up data; then every menu and form of eight pages in Arabic at 375 px.

**Fixed.**
- Arabic drew figures backwards: "70%", "C+", "2026-27" in the KPI pace, the funnel, My KPIs, Career, the appraisal
  pages and the titles that name a cycle. Each now stands in its own run.
- On a phone, two tabs of the appraisal set-up and the "Applies to" box of Arrange stood partly off the screen.
- The top bar and My profile use a person's Arabic name on an Arabic screen.
- The riyal is one word (ريال); it was also ر.س and SAR.
- Seven appraisal messages used Eastern digits.
- Settings: money is grouped (400,000) and a grade band reads From before To. A report's Pipeline value has no halalas.

**Tests.** `tests/e2e/arabic-figures-read-the-right-way-round.alone.spec.ts` reads each figure off the screen from left
to right, and saves a card, a project, a task, a report line and an arrangement in Arabic at 375 px, each looked at again
after a reload. `tests/unit/words/arabic-figures-stay-in-order.test.tsx` holds the words. Sabotages:
`tests/sabotage/arabic-figures-read-the-right-way-round.mjs`.

**Left as it is.** Settings has an empty table heading and skips a heading level; the empty
Partnerships board cannot be scrolled by keyboard. Small, and older than these landings' screens in part.
