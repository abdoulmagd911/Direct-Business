// Landing 84 (V740 to V749) — the values on their way to a person's own page, in the browser
// (tests/e2e/landing-84-more-settings.alone.spec.ts). Each sabotage takes one hand-over back.
const E2E = 'e2e:tests/e2e/landing-84-more-settings.alone.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l84-the-values-never-reach-the-pages',
    breaks: [E2E],
    expect: 'and the words say four days',
    edits: [{ file: 'src/app/(app)/layout.tsx', find: '        rules={app.rules}\n', replace: '' }],
  },
  {
    name: 'e2e-l84-the-bands-keep-their-old-words',
    breaks: [E2E],
    expect: 'the second band by its days',
    edits: [
      {
        file: 'src/modules/finance/checks.ts',
        find: '{ from: s.first + 1, to: s.second }',
        replace: '{ from: 31, to: 60 }',
      },
    ],
  },
  {
    name: 'e2e-l84-an-activity-type-says-nothing-of-what-it-counts-as',
    breaks: [E2E],
    expect: 'Counts as',
    edits: [
      {
        file: 'src/modules/settings/screens/ListEditor.tsx',
        find: "  activity_type: [{ col: 'counts_as', options: ['call', 'meeting'], optional: true, later: true }],\n",
        replace: '',
      },
    ],
  },
];
