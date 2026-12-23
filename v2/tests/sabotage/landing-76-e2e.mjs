// Landing 76 — the Pipeline in the browser (tests/e2e/landing-76-the-pipeline.spec.ts and its Arabic spec).
const E2E = 'e2e:tests/e2e/landing-76-the-pipeline.spec.ts';
const ARABIC = 'e2e:tests/e2e/landing-76-arabic.alone.spec.ts';
const DIR = 'src/modules/pipeline';

export const sabotages = [
  {
    name: 'e2e-l76-a-new-card-is-sent-without-its-no-id',
    breaks: [E2E],
    expect: 'a board on a PC',
    edits: [
      {
        file: `${DIR}/screens/CardSheet.tsx`,
        find: 'p_id: (card?.id ?? null) as string,',
        replace: 'p_id: card?.id as string,',
      },
    ],
  },
  {
    name: 'e2e-l76-a-card-is-not-dragged-by-its-face',
    breaks: [E2E],
    expect: 'a board on a PC',
    edits: [{ file: `${DIR}/screens/CardBoard.tsx`, find: '          data-drag-surface\n', replace: '' }],
  },
  {
    name: 'e2e-l76-a-phone-shows-every-stage-at-once',
    breaks: [E2E],
    expect: 'on a phone: one stage at a time',
    edits: [{ file: `${DIR}/screens/CardBoard.tsx`, find: "s.id !== p.phone && 'max-sm:hidden',", replace: '' }],
  },
  {
    name: 'e2e-l76-the-board-keeps-its-english-name-in-arabic',
    breaks: [ARABIC],
    expect: 'Arabic: the Pipeline reads right to left',
    edits: [
      {
        file: `${DIR}/board.ts`,
        find: "(locale === 'ar' && x.name_ar ? x.name_ar : x.name_en);",
        replace: "(locale === 'xx' && x.name_ar ? x.name_ar : x.name_en);",
      },
    ],
  },
];
