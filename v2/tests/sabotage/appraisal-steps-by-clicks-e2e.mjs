// Tracker row 182 (V891, V892) — the steps of an appraisal in the browser
// (tests/e2e/the-steps-of-an-appraisal-by-clicks.alone.spec.ts).
const E2E = 'e2e:tests/e2e/the-steps-of-an-appraisal-by-clicks.alone.spec.ts';
const STEPS = 'src/modules/appraisal/screens/setup/SetupSteps.tsx';

export const sabotages = [
  {
    name: 'e2e-steps-an-empty-name-says-nothing',
    breaks: [E2E],
    expect: 'an empty name is refused in words',
    edits: [{ file: STEPS, find: '    setTried(true);\n    if (bad', replace: '    if (bad' }],
  },
  {
    name: 'e2e-steps-a-started-cycle-is-offered-its-names',
    breaks: [E2E],
    expect: 'a started cycle keeps its names',
    edits: [
      {
        file: STEPS,
        find: '            {!started ? (\n              <>',
        replace: '            {!locked ? (\n              <>',
      },
    ],
  },
];
