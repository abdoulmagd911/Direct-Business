// Landing 78 — the Overview's periods, its arrangement and its place in the menu (V710, V711, V713), without a browser.
const UNIT = 'unit:tests/unit/overview/landing-78-the-overviews-periods-and-arrangement.test.ts';
const MENU = 'unit:tests/unit/shell/the-menu-shows-a-page-where-the-person-can-open-it.test.ts';
const TYPES = 'src/modules/overview/types.ts';

export const sabotages = [
  {
    name: 'l78-the-appraisal-year-starts-in-january',
    breaks: [UNIT],
    expect: 'an appraisal year starts on 1 April and is named by both its years',
    edits: [{ file: TYPES, find: 'return Number(day.slice(5, 7)) >= 4 ? year : year - 1;', replace: 'return year;' }],
  },
  {
    name: 'l78-the-address-opens-the-team-for-anyone',
    breaks: [UNIT],
    expect: 'never opens the team for someone who does not see it, whatever the address says',
    edits: [{ file: TYPES, find: "canTeam && one(q.view) !== 'me'", replace: "one(q.view) !== 'me'" }],
  },
  {
    name: 'l78-a-block-moved-down-slips-into-the-hidden',
    breaks: [UNIT],
    expect: 'moves one step among its own side and stops at the end of it',
    edits: [{ file: TYPES, find: ' || other.shown !== list[from]!.shown', replace: '' }],
  },
  {
    name: 'l78-the-overview-takes-a-place-in-the-phone-bar',
    breaks: [MENU],
    expect: 'keeps the Overview out of the phone bar while four other pages fill it, and first in More (V710)',
    edits: [
      {
        file: 'src/ui/shell/nav.ts',
        find: 'const first = [...start.filter((e) => !e.barSkip), ...start.filter((e) => e.barSkip)].slice(0, 4);',
        replace: 'const first = start.slice(0, 4);',
      },
    ],
  },
];
