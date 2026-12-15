// Landing 61 (the owner's yes, 15 Dec) — the task shows the idea it became. Each sabotage takes one promise back; the
// test named must go red for it.
const CHIP = 'src/modules/my-day/screens/NoteBits.tsx';
const UNIT = 'unit:tests/unit/my-day/landing-61-a-task-shows-the-idea-it-became.test.tsx';

export const sabotages = [
  {
    name: 'l61-the-chip-never-says-idea',
    breaks: [UNIT],
    expect: '> says "From idea" for an idea, with its title, and opens the note',
    edits: [
      {
        file: CHIP,
        find: "{t(note.idea ? 'pages.myDay.note.fromIdea' : 'pages.myDay.note.fromNote')}",
        replace: "{t('pages.myDay.note.fromNote')}",
      },
    ],
  },
  {
    name: 'l61-the-chip-always-says-idea',
    breaks: [UNIT],
    expect: '> says "From note" for a note that was not an idea',
    edits: [
      {
        file: CHIP,
        find: "{t(note.idea ? 'pages.myDay.note.fromIdea' : 'pages.myDay.note.fromNote')}",
        replace: "{t('pages.myDay.note.fromIdea')}",
      },
    ],
  },
];
