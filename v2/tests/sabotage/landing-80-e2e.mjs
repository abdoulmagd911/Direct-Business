// Landing 80 (V674, V675) — the look in the browser (tests/e2e/landing-80-themes.spec.ts and its settings twin). Each
// sabotage takes one promise back on the real page, and the spec must go red for it with the words named.
const E2E = 'e2e:tests/e2e/landing-80-themes.spec.ts';
const SETTINGS = 'e2e:tests/e2e/landing-80-look-settings.alone.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l80-the-accents-are-not-in-the-page',
    breaks: [E2E],
    expect: 'the preview is drawn in the accent being tried',
    edits: [
      {
        file: 'src/app/layout.tsx',
        find: 'accentCss(offered(app.look ?? START_LOOK))',
        replace: "(accentCss(offered(app.look ?? START_LOOK)), '')",
      },
    ],
  },
  {
    name: 'e2e-l80-a-hidden-accent-stays-on',
    breaks: [SETTINGS],
    expect: 'a hidden accent gives way to the starting one',
    edits: [{ file: 'src/core/prefs/look.ts', find: 'offered(look).some((a)', replace: 'look.accents.some((a)' }],
  },
];
