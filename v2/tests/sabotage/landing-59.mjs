// Landing 59 (29 Nov, the owner's review of 26 Nov, item 3: "I do not see any achievements") · the achievements list
// says how an achievement gets here when it is empty, names the filters that narrow it, and says when the device is
// switched into a TEST person. Each sabotage takes one of those back; the test named must go red for it.
const LIST = 'src/modules/perf/screens/AchievementList.tsx';
const TYPES = 'src/modules/perf/types.ts';
const UNIT = 'unit:tests/unit/achievements/landing-59-an-empty-list-says-how-achievements-get-here.test.tsx';

export const sabotages = [
  {
    name: 'l59-an-empty-list-says-nothing-of-how',
    breaks: [UNIT],
    expect: '> names the three ways in, and that finishing a task logs none by itself',
    edits: [
      {
        file: LIST,
        find: '      {page && page.rows.length === 0 && !filtered ? <HowTheyGetHere canLog={canLog} /> : null}\n',
        replace: '',
      },
    ],
  },
  {
    name: 'l59-the-how-forgets-a-task-logs-none-by-itself',
    breaks: [UNIT],
    expect: '> names the three ways in, and that finishing a task logs none by itself',
    edits: [{ file: LIST, find: "        <li>{t('notByItself')}</li>\n", replace: '' }],
  },
  {
    name: 'l59-the-how-shows-over-a-filtered-list',
    breaks: [UNIT],
    expect: '> is not shown once there is an achievement, nor when a filter emptied the list',
    edits: [
      {
        file: LIST,
        find: '{page && page.rows.length === 0 && !filtered ? <HowTheyGetHere',
        replace: '{page && page.rows.length === 0 ? <HowTheyGetHere',
      },
    ],
  },
  {
    name: 'l59-a-reader-who-cannot-log-is-not-told-why',
    breaks: [UNIT],
    expect: '> tells a reader who cannot log what it takes, and only that reader',
    edits: [
      {
        file: LIST,
        find: '{canLog ? null : <p data-achievements-how-read-only>',
        replace: '{canLog || true ? null : <p data-achievements-how-read-only>',
      },
    ],
  },
  {
    name: 'l59-the-filters-go-unnamed',
    breaks: [UNIT],
    expect: '> names them over a list that has rows too',
    edits: [{ file: LIST, find: '      {active.length ? (', replace: '      {active.length && false ? (' }],
  },
  {
    name: 'l59-mine-goes-unnamed',
    breaks: [UNIT],
    expect: '> names every one that is on, the category by its name and the month in full',
    edits: [{ file: LIST, find: "    filter.mine ? t('filters.mine') : null,\n", replace: '' }],
  },
  {
    name: 'l59-the-switch-goes-unsaid',
    breaks: [UNIT],
    expect: '> names the TEST person, empty list or not',
    edits: [{ file: LIST, find: '      {viewingAs ? (', replace: '      {viewingAs && false ? (' }],
  },
  {
    name: 'l59-the-switch-is-said-when-not-switched',
    breaks: [UNIT],
    expect: "> takes the name only while switched, in the reader's language",
    edits: [{ file: TYPES, find: '  if (!me.test_switch) return null;\n', replace: '' }],
  },
];
