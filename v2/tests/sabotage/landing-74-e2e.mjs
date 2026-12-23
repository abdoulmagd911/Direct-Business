// Landing 74 (V672) — the Vision board in the browser (tests/e2e/landing-74-vision-board.spec.ts and its Arabic twin).
// Each sabotage takes one promise back on the real page, and the spec must go red for it with the words named.
const SCREEN = 'src/modules/vision/screens/VisionBoard.tsx';
const E2E = 'e2e:tests/e2e/landing-74-vision-board.spec.ts';
const ARABIC = 'e2e:tests/e2e/landing-74-vision-board-arabic.alone.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l74-every-column-at-once-on-a-phone',
    breaks: [E2E],
    expect: 'one column at a time on a phone',
    edits: [{ file: SCREEN, find: "closed && 'max-md:hidden',", replace: '' }],
  },
  {
    name: 'e2e-l74-the-arabic-board-keeps-the-english-names',
    breaks: [ARABIC],
    expect: 'a column goes by its Arabic name',
    edits: [{ file: SCREEN, find: "(locale === 'ar' ? x.title_ar : x.title_en);", replace: 'x.title_en;' }],
  },
];
