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
  {
    // V730: a server answer that equals the one before is not looked at, so an undone look stays on the page
    name: 'e2e-l80-an-undone-look-stays-on-the-page',
    breaks: [E2E],
    expect: 'the page follows an Undo that overtook its re-read',
    edits: [{ file: 'src/ui/shell/PrefsSync.tsx', find: ', accent, answer]);', replace: ', accent]);' }],
  },
  {
    name: 'e2e-l80-the-re-read-throws-a-later-pick-away',
    breaks: [E2E],
    expect: 'the later pick is kept',
    edits: [
      {
        file: 'src/modules/org/screens/MyLook.tsx',
        find: 'pick === was || pick === sent;',
        replace: 'pick === was || pick !== was;',
      },
    ],
  },
  {
    name: 'l80-a-late-fade-brings-the-older-look-back',
    breaks: ['unit:tests/unit/prefs.test.ts'],
    expect: 'the last look asked for is the one worn',
    edits: [{ file: 'src/core/prefs/index.ts', find: 'const now = wanted ?? prefs;', replace: 'const now = prefs;' }],
  },
];
