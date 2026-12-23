// Landing 81 in the browser: the same rules on the real page, against the real reads.
const E2E = 'e2e:tests/e2e/landing-81-every-number-is-the-rows-you-see.spec.ts';

export const sabotages = [
  {
    name: 'l81-e2e-the-bell-counts-notices',
    breaks: [E2E],
    expect: 'the bell counts the items it lists',
    edits: [
      {
        file: 'src/core/notify/shown.ts',
        find: 'return { total: shownItems(rows).filter((s) => s.unread).length + older, older };',
        replace: 'return { total: everyUnread, older };',
      },
    ],
  },
];
