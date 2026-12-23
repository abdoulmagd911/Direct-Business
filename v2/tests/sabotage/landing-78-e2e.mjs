// Landing 78 — the Overview in the browser (tests/e2e/landing-78-overview.spec.ts and its Arabic half).
const E2E = 'e2e:tests/e2e/landing-78-overview.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l78-a-hidden-block-is-still-drawn',
    breaks: [E2E],
    expect: 'a person arranges their own blocks',
    edits: [{ file: 'src/modules/overview/read.ts', find: '.filter((b) => b.shown)', replace: '.filter(() => true)' }],
  },
  {
    name: 'e2e-l78-the-appraisal-year-turns-round-in-arabic',
    breaks: ['e2e:tests/e2e/landing-78-overview-arabic.alone.spec.ts'],
    expect: 'the Overview and Arrange read right to left',
    edits: [
      {
        file: 'src/modules/overview/screens/Overview.tsx',
        find: 'appraisal: `\\u2066${appraisalLabel(appraisalYearOf(today, start), start)}\\u2069`,',
        replace: 'appraisal: appraisalLabel(appraisalYearOf(today, start), start),',
      },
    ],
  },
];
