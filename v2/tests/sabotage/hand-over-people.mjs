// Sabotage for the people the hand-over window offers (V886).
export const sabotages = [
  {
    name: 'the-hand-over-window-ignores-who-can-open-it',
    breaks: ['unit:tests/unit/org/hand-over-people.test.ts'],
    expect: 'offers only those who can open all of the work',
    edits: [
      {
        file: 'src/modules/org/open-work.ts',
        find: 'people.filter((x) => can.includes(x.id))',
        replace: 'people',
      },
    ],
  },
];
