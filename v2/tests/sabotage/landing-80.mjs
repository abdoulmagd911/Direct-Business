// Landing 80 (V674, V675) — the look on the screen. Each sabotage takes one promise back; the test named must go red for
// it. The database's side is in supabase/tests/sabotage (LOOK-01), the browser's in landing-80-e2e.mjs.
const READ = 'unit:tests/unit/look/landing-80-an-accent-is-read-the-same-everywhere.test.ts';
const DRAWN = 'unit:tests/unit/look/landing-80-the-look-is-tried-and-edited.test.tsx';
const LOOK = 'src/core/prefs/look.ts';
const MINE = 'src/modules/org/screens/MyLook.tsx';
const EDITOR = 'src/modules/settings/screens/LookEditor.tsx';

export const sabotages = [
  {
    name: 'l80-the-screen-lets-a-light-accent-through',
    breaks: [READ],
    expect: '> answers as the database does',
    edits: [{ file: LOOK, find: 'if (contrast(WHITE, c) < AA ||', replace: 'if (contrast(WHITE, c) < 3 ||' }],
  },
  {
    name: 'l80-words-in-dark-keep-the-buttons-colour',
    breaks: [READ],
    expect: '> every accent that is let through reads at 4.5 to 1 wherever words stand on it or in it',
    edits: [{ file: LOOK, find: "'accent-text': to(WHITE, 45),", replace: "'accent-text': hex(c)," }],
  },
  {
    name: 'l80-a-hidden-accent-is-still-worn',
    breaks: [READ],
    expect: '> is what new people start with once a mode or an accent is taken away',
    edits: [{ file: LOOK, find: 'offered(look).some((a)', replace: 'look.accents.some((a)' }],
  },
  {
    name: 'l80-trying-an-accent-changes-the-app',
    breaks: [DRAWN],
    expect: '> a pick changes the preview only; Apply saves the two together',
    edits: [{ file: MINE, find: 'onChange={setAccent}', replace: 'onChange={(k) => (setAccent(k), wearAccent(k))}' }],
  },
  {
    name: 'l80-the-accent-is-offered-with-mode-only',
    breaks: [DRAWN],
    expect: '> with Mode only there is no accent to pick',
    edits: [{ file: MINE, find: "look.may_change === 'mode_and_accent';", replace: "look.may_change !== 'none';" }],
  },
  {
    name: 'l80-a-colour-nobody-could-read-can-be-sent',
    breaks: [DRAWN],
    expect: '> refuses a colour nobody could read, with the reason under its row, until it is put right',
    edits: [{ file: EDITOR, find: 'disabled={!dirty || problems.some(Boolean)}', replace: 'disabled={!dirty}' }],
  },
  {
    name: 'l80-the-starting-accent-can-be-removed',
    breaks: [DRAWN],
    expect: '> locks what new people start with: it is neither hidden nor removed',
    edits: [
      {
        file: EDITOR,
        find: 'disabled={inUse}\n                        onClick',
        replace: 'disabled={false}\n                        onClick',
      },
    ],
  },
];
