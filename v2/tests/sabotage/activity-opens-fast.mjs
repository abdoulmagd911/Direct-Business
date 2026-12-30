// V790 — Activity reads one change more than a page shows instead of counting the whole log.
const PAGE_TEST = 'unit:tests/unit/pages/landing-69-the-activity-page-asks-for-the-whole-day-and-the-search.test.tsx';
const file = 'src/modules/settings/activity-filters.ts';

export const sabotages = [
  {
    name: 'activity-never-says-older-changes-wait',
    breaks: [PAGE_TEST],
    expect: 'older ones wait',
    edits: [{ file, find: 'earlier: read.length > ACTIVITY_PAGE', replace: 'earlier: false' }],
  },
  {
    name: 'activity-shows-the-change-that-only-says-more-wait',
    breaks: [PAGE_TEST],
    expect: 'a longer log shows five hundred and says that older ones wait',
    edits: [{ file, find: 'read.slice(0, ACTIVITY_PAGE)', replace: 'read' }],
  },
];
