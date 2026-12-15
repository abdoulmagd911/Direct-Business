// Landing 60 (15 Dec) — the plan lifecycle in the browser (tests/e2e/landing-60-plan-lifecycle.spec.ts). Each
// sabotage takes one promise back on the real page, and the spec must go red for it with the words named.
const PLAN = 'src/modules/perf/screens/PlanDetailScreen.tsx';
const PACE = 'src/modules/perf/screens/KpiPace.tsx';
const E2E = 'e2e:tests/e2e/landing-60-plan-lifecycle.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l60-the-plan-screen-keeps-the-old-status',
    breaks: [E2E],
    expect: 'the plan screen shows the new status at once',
    edits: [{ file: PLAN, find: 'data-plan-status={plan.status}>', replace: 'data-plan-status="draft">' }],
  },
  {
    name: 'e2e-l60-the-draft-note-is-gone',
    breaks: [E2E],
    expect: 'a month with only draft targets says so',
    edits: [
      {
        file: PACE,
        find: "message={answer.draft_hidden > 0 ? t('emptyDraft', { count: answer.draft_hidden }) : t('empty')}",
        replace: "message={t('empty')}",
      },
    ],
  },
];
