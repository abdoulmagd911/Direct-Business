// Sabotages for the three themes and the profile colour that is gone (V636, owner 14 Oct; builder B).
const UNIT = 'unit:tests/unit/prefs.test.ts';
const E2E = 'e2e:tests/e2e/three-themes.spec.ts';
const AVATAR = 'unit:tests/unit/ui/the-avatar-has-no-colour-ring.test.tsx';

// One break, planted for each of its two tests: CI runs unit and end-to-end breaks in different jobs (V556).
const COLORFUL_IS_OFFERED = [
  {
    file: 'src/core/prefs/index.ts',
    find: "export const THEMES = ['light', 'dark', 'direct', 'turquoise', 'system'] as const;",
    replace: "export const THEMES = ['light', 'dark', 'colorful', 'direct', 'turquoise', 'system'] as const;",
  },
];

export const sabotages = [
  {
    name: 'colorful-is-offered-again',
    breaks: [UNIT],
    expect: 'Light, Dark, Direct',
    edits: COLORFUL_IS_OFFERED,
  },
  {
    name: 'e2e-colorful-is-offered-again',
    breaks: [E2E],
    expect: 'Light, Dark, Direct',
    edits: COLORFUL_IS_OFFERED,
  },
  {
    name: 'colorful-reads-as-itself',
    breaks: [UNIT],
    expect: 'a theme saved while Colorful was offered reads as Light',
    edits: [
      {
        file: 'src/core/prefs/index.ts',
        find: "stored === 'colorful' ? 'light' : (THEMES.find((t) => t === stored) ?? null);",
        replace: 'THEMES.find((t) => t === stored) ?? null;',
      },
    ],
  },
  {
    name: 'the-default-theme-is-direct-again',
    breaks: [UNIT],
    expect: 'defaults: Light theme',
    edits: [
      {
        file: 'src/core/prefs/index.ts',
        find: "theme: { cookie: 'v2.theme', values: THEMES, default: 'light' },",
        replace: "theme: { cookie: 'v2.theme', values: THEMES, default: 'direct' },",
      },
    ],
  },
  {
    name: 'my-profile-has-no-theme-box',
    breaks: [E2E],
    expect: 'the page wears the pick',
    edits: [
      {
        file: 'src/modules/org/screens/MyProfile.tsx',
        find: "onChange={(v) => void save({ theme: v as Profile['theme'] })}",
        replace: 'onChange={() => {}}',
      },
    ],
  },
  {
    name: 'the-avatar-draws-a-colour-ring-again',
    breaks: [AVATAR],
    expect: 'the initials have no colour ring',
    edits: [
      {
        file: 'src/ui/Avatar.tsx',
        find: "const tint = 'bg-accent-soft';",
        replace: "const tint = 'bg-accent-soft shadow-[inset_0_0_0_1.5px_var(--c3)]';",
      },
    ],
  },
];
