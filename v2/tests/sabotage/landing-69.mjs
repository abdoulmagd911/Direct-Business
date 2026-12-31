// Landing 69 (the review of 2 Dec, findings F-18, F-19, F-21, F-22 and F-23) · the Activity page: "Since" is the
// whole day, the log is searched, a line opens the record it lives on, a changed field that points at another record
// reads by that record's name, and no kind of record is shown by the name the code calls it. Each sabotage takes one
// of those back; the test named must go red for it. The database: HIST-04 and its own sabotages.
const RULES = 'src/modules/settings/activity-filters.ts';
const PAGE = 'src/app/(app)/activity/page.tsx';
const SCREEN = 'src/modules/settings/screens/ActivityScreen.tsx';
const TIMELINE = 'src/ui/record/ActivityTimeline.tsx';
const RULES_TEST = 'unit:tests/unit/settings/landing-69-since-is-the-whole-day-and-a-search-has-its-words.test.ts';
const PAGE_TEST = 'unit:tests/unit/pages/landing-69-the-activity-page-asks-for-the-whole-day-and-the-search.test.tsx';
const SCREEN_TEST = 'unit:tests/unit/shell/landing-69-the-activity-log-is-searched-and-its-rows-open-and-name.test.tsx';

export const sabotages = [
  // ---- F-19
  {
    name: 'l69-since-starts-at-noon',
    breaks: [RULES_TEST, PAGE_TEST],
    // both tests say it: "from the first moment of that day in Riyadh"
    expect: 'from the first moment of that day in Riyadh',
    edits: [{ file: RULES, find: 'new Date(`${day}T00:00:00+03:00`)', replace: 'new Date(`${day}T12:00:00+03:00`)' }],
  },
  {
    name: 'l69-the-page-works-its-own-since-out',
    breaks: [PAGE_TEST],
    expect: '> the rows are asked from 00:00 Riyadh of the day',
    edits: [
      {
        file: PAGE,
        find: '    const sinceIso = sinceInstant(parseDueDay(filters.since));',
        replace:
          '    const day = parseDueDay(filters.since);\n    const sinceIso = day ? new Date(`${day}T12:00:00+03:00`).toISOString() : undefined;',
      },
    ],
  },
  // ---- F-18
  {
    name: 'l69-one-letter-is-a-search',
    breaks: [RULES_TEST, PAGE_TEST],
    expect: 'is no search',
    edits: [{ file: RULES, find: 'export const SEARCH_MIN = 2;', replace: 'export const SEARCH_MIN = 1;' }],
  },
  {
    name: 'l69-the-settings-search-needs-one-word-only',
    breaks: [RULES_TEST],
    expect: '> a row says the search when its words carry every typed word, whatever the case',
    edits: [
      { file: RULES, find: '    .every((w) => hay.includes(w));', replace: '    .some((w) => hay.includes(w));' },
    ],
  },
  {
    name: 'l69-the-page-forgets-the-search',
    breaks: [PAGE_TEST],
    expect: '> the read takes the typed words, with the other filters',
    edits: [
      { file: PAGE, find: '    const asked = searchAsked(filters.q);', replace: "    const asked = searchAsked('');" },
    ],
  },
  {
    // V790: it was "the total counts the whole log"; the page no longer counts it at all
    name: 'l69-the-page-counts-the-whole-log-again',
    breaks: [PAGE_TEST],
    expect: '> a longer log shows five hundred and says that older ones wait',
    edits: [
      {
        file: PAGE,
        find: '    return { ...activityPage(loggedRows(read)), sinceIso };',
        replace:
          "    await serverRpc('activity_total', {});\n    return { ...activityPage(loggedRows(read)), sinceIso };",
      },
    ],
  },
  {
    name: 'l69-the-screen-has-no-search-box',
    breaks: [SCREEN_TEST],
    expect: '> a search box sits with the filters on Changes',
    edits: [{ file: SCREEN, find: '                  data-activity-search\n', replace: '' }],
  },
  {
    name: 'l69-a-search-drops-the-other-filters',
    breaks: [SCREEN_TEST],
    expect: '> Enter writes the typed words into the address, beside the filters already on',
    edits: [
      {
        file: SCREEN,
        find: '                  setFilter({ q: searchWords(typed) });',
        replace:
          '                  router.push(`${pathname}?tab=${current}&q=${encodeURIComponent(searchWords(typed))}`);',
      },
    ],
  },
  {
    name: 'l69-earlier-pages-forget-the-search',
    breaks: [SCREEN_TEST],
    expect: '> "Show earlier" asks for older pages of the same search',
    edits: [{ file: SCREEN, find: '    p_q: searchAsked(search),\n', replace: '' }],
  },
  {
    name: 'l69-no-match-says-no-changes-yet',
    breaks: [SCREEN_TEST],
    expect: '> filters that leave nothing say so, with the way back to the whole log',
    edits: [
      {
        file: SCREEN,
        find: '  const filtering = Boolean(filters.actor || filters.entity || filters.since || search);',
        replace: '  const filtering = Boolean(filters.entity && !search && search);',
      },
    ],
  },
  {
    name: 'l69-the-settings-log-is-not-searched',
    breaks: [SCREEN_TEST],
    expect: '> the Settings log is searched over the words its rows show',
    edits: [{ file: SCREEN, find: '        search,\n      ),\n  );', replace: "        '',\n      ),\n  );" }],
  },
  // ---- F-21
  {
    name: 'l69-a-contacts-line-opens-nothing',
    breaks: [SCREEN_TEST],
    expect: '> a contact’s line is a link to its organisation',
    edits: [
      {
        file: TIMELINE,
        find: "                (typeof owner === 'string' && owner ? `/partners/${owner}` : null) ??\n                (marksAsLeft(r) ? null : entityRoute(r.home?.entity, r.home?.id));",
        replace: "                (typeof owner === 'string' && owner ? `/partners/${owner}` : null);",
      },
    ],
  },
  {
    name: 'l69-a-home-beats-the-records-own-page',
    breaks: [SCREEN_TEST],
    expect: '> a record with a page of its own still opens itself, whatever home is named',
    edits: [
      {
        file: TIMELINE,
        find: '                entityRoute(c?.entity, c?.id) ??\n',
        replace:
          '                entityRoute(r.home?.entity, r.home?.id) ??\n                entityRoute(c?.entity, c?.id) ??\n',
      },
    ],
  },
  // ---- F-22
  {
    name: 'l69-a-pointed-at-record-reads-as-a-dash',
    breaks: [SCREEN_TEST],
    expect: '> names the tier, never "— → —"',
    edits: [
      {
        file: TIMELINE,
        find: "    const word = typeof value === 'string' ? named.get(value) : undefined;",
        replace: '    const word = undefined as { en: string | null; ar: string | null } | undefined;',
      },
    ],
  },
  {
    name: 'l69-arabic-reads-the-english-name',
    breaks: [SCREEN_TEST],
    expect: '> in Arabic by its Arabic name, and by the English one where it has no Arabic',
    edits: [
      {
        file: TIMELINE,
        find: "    return (locale === 'ar' ? (word.ar ?? word.en) : (word.en ?? word.ar)) ?? null;",
        replace: '    return word.en ?? word.ar ?? null;',
      },
    ],
  },
  // ---- F-23
  {
    name: 'l69-a-kind-reads-by-its-code-name',
    breaks: [SCREEN_TEST],
    expect: '> a kind with no word of its own reads in plain words',
    edits: [
      {
        file: SCREEN,
        find: '      entities.push({ key: e.key, label: t.has(e.label) ? t(e.label) : plainWords(e.key) });',
        replace: '      entities.push({ key: e.key, label: t.has(e.label) ? t(e.label) : e.key });',
      },
    ],
  },
];
