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
    name: 'e2e-l78-the-arabic-overview-falls-back-to-english',
    breaks: ['e2e:tests/e2e/landing-78-overview-arabic.alone.spec.ts'],
    expect: 'the Overview and Arrange read right to left',
    edits: [
      {
        file: 'src/modules/overview/screens/Overview.tsx',
        find: '        heading={dayHeading(noon(today), locale)}\n        line={t(',
        replace: "        heading={dayHeading(noon(today), 'en')}\n        line={((k: string) => k)(",
      },
    ],
  },
];
