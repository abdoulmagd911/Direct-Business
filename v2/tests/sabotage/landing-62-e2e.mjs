// Landing 62 (15 Dec) — the appraisal's evidence view in the browser (tests/e2e/landing-62-appraisal-evidence.spec.ts).
const SCREEN = 'src/modules/appraisal/screens/AppraisalEvidence.tsx';
const PLAN = 'src/modules/perf/screens/PlanDetailScreen.tsx';
const E2E = 'e2e:tests/e2e/landing-62-appraisal-evidence.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l62-an-uncounted-achievement-does-not-say-why',
    breaks: [E2E],
    expect: 'an achievement with no evidence says it is not counted',
    edits: [{ file: SCREEN, find: "{t('notCountedNoEvidence')}", replace: "{t('counted')}" }],
  },
  {
    name: 'e2e-l62-a-personal-category-saves-no-section',
    breaks: [E2E],
    expect: 'a personal category’s achievement shows under its appraisal section',
    edits: [
      {
        file: PLAN,
        find: "        values.scope = 'personal';\n        values.appraisal_section_code = draft.section;\n",
        replace: '',
      },
    ],
  },
];
