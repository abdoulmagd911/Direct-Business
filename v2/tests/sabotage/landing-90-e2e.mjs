// Landing 90 in the browser: the promises of the page, each broken in its code, and its browser test turns red.
const LOAD = 'e2e:tests/e2e/landing-90-load-from-a-file.spec.ts';
const ARABIC = 'e2e:tests/e2e/landing-90-arabic.alone.spec.ts';
const SCREEN = 'src/modules/partners/screens/LoadFromFile.tsx';

export const sabotages = [
  {
    // the answer a person gives never reaches the database
    name: 'l90-e2e-a-choice-is-not-sent',
    breaks: [LOAD],
    expect: 'Load 3 organisations',
    edits: [{ file: SCREEN, find: '{ ...r, choice: c[r.row] } : r', replace: '{ ...r } : r' }],
  },
  {
    name: 'l90-e2e-everyone-is-offered-the-load',
    breaks: [LOAD],
    expect: 'data-partner-load',
    edits: [
      {
        file: 'src/modules/partners/screens/PartnersList.tsx',
        find: 'const mayLoad = full && me.capabilities.includes(`${page}.identify`);',
        replace: 'const mayLoad = true;',
      },
      {
        file: 'src/modules/partners/screens/PartnersList.tsx',
        find: '          mayAdd ? (\n            <>',
        replace: '          true ? (\n            <>',
      },
    ],
  },
  {
    // the match is a fixed width: it runs off a phone's side
    name: 'l90-e2e-the-match-runs-off-the-phone',
    breaks: [ARABIC],
    expect: 'nothing past the side of the screen',
    edits: [
      {
        file: SCREEN,
        find: 'grid gap-x-6 gap-y-3 md:grid-cols-2',
        replace: 'grid w-[60rem] gap-x-6 gap-y-3 md:grid-cols-2',
      },
    ],
  },
];
