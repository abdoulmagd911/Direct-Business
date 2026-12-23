// Landing 75 (V673) — the Career view in the browser (tests/e2e/landing-75-career-view.spec.ts and its Arabic twin).
// Each sabotage takes one promise back on the real page, and the spec must go red for it with the words named.
const SCREEN = 'src/modules/career/screens/CareerView.tsx';
const E2E = 'e2e:tests/e2e/landing-75-career-view.spec.ts';
const ARABIC = 'e2e:tests/e2e/landing-75-career-view-arabic.alone.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l75-view-them-opens-another-year',
    breaks: [E2E],
    expect: 'the achievements of that cycle',
    edits: [{ file: SCREEN, find: 'cycle=${c.evidence_from}&', replace: 'cycle=${c.ends_on}&' }],
  },
  {
    name: 'e2e-l75-the-arabic-view-keeps-the-english-names',
    breaks: [ARABIC],
    expect: 'a block goes by its Arabic name',
    edits: [{ file: SCREEN, find: "locale === 'ar' ? b.title_ar : b.title_en;", replace: 'b.title_en;' }],
  },
];
