// Landing 69 (the review of 2 Dec) — the Activity page on the real stack. Each sabotage takes one fix back and the
// browser test must go red for it. The rules themselves: tests/sabotage/landing-69.mjs; the database: HIST-04.
const PAGE = 'src/app/(app)/activity/page.tsx';
const SCREEN = 'src/modules/settings/screens/ActivityScreen.tsx';
const TIMELINE = 'src/ui/record/ActivityTimeline.tsx';
const E2E = 'e2e:tests/e2e/landing-69-activity-search-links-and-names.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l69-the-screen-has-no-search-box',
    breaks: [E2E],
    expect: 'the Activity page has a search box',
    edits: [{ file: SCREEN, find: '                  data-activity-search\n', replace: '' }],
  },
  {
    name: 'e2e-l69-the-page-forgets-the-search',
    breaks: [E2E],
    expect: 'only the three made-up changes are listed',
    edits: [
      { file: PAGE, find: '    const asked = searchAsked(filters.q);', replace: "    const asked = searchAsked('');" },
    ],
  },
  {
    name: 'e2e-l69-a-contacts-line-opens-nothing',
    breaks: [E2E],
    expect: 'line opens its organisation',
    edits: [
      {
        file: TIMELINE,
        find: "                (typeof owner === 'string' && owner ? `/partners/${owner}` : null) ??\n                (marksAsLeft(r) ? null : entityRoute(r.home?.entity, r.home?.id));",
        replace: "                (typeof owner === 'string' && owner ? `/partners/${owner}` : null);",
      },
    ],
  },
  {
    name: 'e2e-l69-a-tier-reads-as-a-dash',
    breaks: [E2E],
    expect: 'the tier is named',
    edits: [
      {
        file: TIMELINE,
        find: "    const word = typeof value === 'string' ? named.get(value) : undefined;",
        replace: '    const word = undefined as { en: string | null; ar: string | null } | undefined;',
      },
    ],
  },
];
