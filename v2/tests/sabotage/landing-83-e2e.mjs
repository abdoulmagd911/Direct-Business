// Landing 83 (V735 to V737) — the settings on their way to a person's own page, in the browser
// (tests/e2e/landing-83-fixed-numbers-as-settings.alone.spec.ts). Each sabotage takes one hand-over back.
const E2E = 'e2e:tests/e2e/landing-83-fixed-numbers-as-settings.alone.spec.ts';
const APP = 'src/app/(app)/layout.tsx';

export const sabotages = [
  {
    name: 'e2e-l83-the-weekend-never-reaches-the-pages',
    breaks: [E2E],
    expect: 'the first day after the new weekend',
    edits: [{ file: APP, find: '        weekendDays={app.weekend_days}\n', replace: '' }],
  },
  {
    name: 'e2e-l83-the-review-day-never-reaches-the-pages',
    breaks: [E2E],
    expect: 'is the review day',
    edits: [{ file: APP, find: '        reviewDay={app.review_day}\n', replace: '' }],
  },
  {
    name: 'e2e-l83-the-sign-in-page-never-hears-the-minutes',
    breaks: [E2E],
    expect: 'try 3',
    edits: [
      {
        file: 'src/app/(auth)/layout.tsx',
        find: '<LockMinutesProvider minutes={app.lock_minutes}>',
        replace: '<LockMinutesProvider>',
      },
    ],
  },
];
