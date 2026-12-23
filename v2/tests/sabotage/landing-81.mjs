// Landing 81 · a number is what the person finds when they open it. Each sabotage takes one rule back, and the test
// named must go red for it. (The database's four are supabase/tests/sabotage/*.sql, by CNT-81 and TSK-09.)
const BELL = 'unit:tests/unit/shell/landing-81-the-bell-counts-what-it-lists.test.tsx';
const TASKS = 'unit:tests/unit/tasks/landing-81-the-task-numbers-say-what-they-count.test.tsx';
const SIDE = 'unit:tests/unit/partners/the-cards-figures-come-from-the-list-read.test.ts';
const CHIPS = 'unit:tests/unit/partners/the-four-cards-filter-the-list-through-the-address.test.tsx';
const LEDGER = 'unit:tests/unit/finance/landing-37-the-ledger-lists-what-is-not-yet-counted.test.tsx';
const RECORD = 'unit:tests/unit/partners/landing-37-a-pending-invoice-on-the-finance-tab.test.tsx';
const FLAGS = 'unit:tests/unit/finance/landing-81-what-needs-attention-counts-every-row-with-no-partner.test.ts';
const SHOWN = 'src/core/notify/shown.ts';
const LIST = 'src/modules/tasks/screens/TaskListScreen.tsx';
const TABS = 'src/modules/partners/screens/record/CompanyTabs.tsx';

export const sabotages = [
  {
    name: 'l81-the-badge-counts-notices-not-items',
    breaks: [BELL],
    expect: '> four comments on one record and one task are two unread: the badge, the day head and the list agree',
    edits: [
      {
        file: SHOWN,
        find: 'return { total: shownItems(rows).filter((s) => s.unread).length + older, older };',
        replace: 'return { total: everyUnread, older };',
      },
    ],
  },
  {
    name: 'l81-older-unread-notices-are-not-said',
    breaks: [BELL],
    expect: '> unread notices past what the list holds are in the number and said under the list',
    edits: [
      {
        file: SHOWN,
        find: '.length + older, older };',
        replace: '.length + older, older: 0 };',
      },
    ],
  },
  {
    name: 'l81-a-cancelled-task-is-not-named',
    breaks: [TASKS],
    expect: '> 2 done and 1 cancelled: the line names both, and the button brings back the 3',
    edits: [{ file: LIST, find: '...(counts.cancelled ?', replace: '...(counts.cancelled < 0 ?' }],
  },
  {
    name: 'l81-show-done-hides-that-some-are-cancelled',
    breaks: [TASKS],
    expect: '> 2 done and 1 cancelled: the line names both, and the button brings back the 3',
    edits: [
      {
        file: LIST,
        find: "closed.some((r) => r.meaning === 'cancelled') ? 'pages.tasks.look.showClosed' : 'pages.tasks.look.showDone',",
        replace: "'pages.tasks.look.showDone',",
      },
    ],
  },
  {
    name: 'l81-a-filtered-line-reads-as-the-whole-tab',
    breaks: [TASKS],
    expect: '> with a filter on, the line says it counts what the filter leaves, and the tab shows no number',
    edits: [{ file: LIST, find: '            {narrowed\n', replace: '            {narrowed && !f\n' }],
  },
  {
    name: 'l81-a-side-tab-shows-the-filtered-number',
    breaks: [SIDE],
    expect: '> a side’s tab says the whole side, and no number while anything narrows the list (V723)',
    edits: [
      {
        file: 'src/modules/partners/screens/list-page.tsx',
        find: '[side]: narrows(filters) ? null : (answer?.total ?? null),',
        replace: '[side]: (narrows(filters), answer?.total ?? null),',
      },
    ],
  },
  {
    name: 'l81-the-phone-chip-has-a-name-of-its-own',
    breaks: [CHIPS],
    expect: '> All · Prospects · Stale, each with its count',
    edits: [
      {
        file: 'src/modules/partners/list/KpiCards.tsx',
        find: "label: t('stale'), count: counts.stale,",
        replace: "label: t('quiet'), count: counts.stale,",
      },
    ],
  },
  {
    name: 'l81-the-ledger-line-counts-the-whole-period',
    breaks: [LEDGER],
    expect: '> the line above the rows says as many as the block lists, whatever the whole period holds (V721)',
    edits: [
      {
        file: 'src/modules/finance/screens/FinanceReport.tsx',
        find: "<span data-ledger-waiting-count>\n              {t('finance.ledger.notYetCountedTitle', { count: waitingRows.length })}",
        replace:
          "<span data-ledger-waiting-count>\n              {t('finance.ledger.notYetCountedTitle', { count: total.unconfirmedImportUnits ?? 0 })}",
      },
    ],
  },
  {
    name: 'l81-a-partner-tab-says-one-row-twice',
    breaks: [RECORD],
    expect: '> the title counts the rows it lists, and no line repeats them (V721)',
    edits: [
      {
        file: TABS,
        find: "Math.max(0, held - everyWaiting.filter((r) => r.source === 'manual').length)",
        replace: 'Math.max(0, held)',
      },
    ],
  },
  {
    name: 'l81-a-hidden-imported-row-is-not-said',
    breaks: [RECORD],
    expect: '> what the list does not show is said beside it, by its own number (V721)',
    edits: [{ file: TABS, find: '{hiddenImports > 0 ? (', replace: '{hiddenImports < 0 ? (' }],
  },
  {
    name: 'l81-a-row-with-two-partners-needs-no-attention',
    breaks: [FLAGS],
    expect: '> counts a row that matches two partners among the rows with no partner',
    edits: [{ file: 'src/modules/finance/figures.ts', find: " + n('match_conflict')", replace: '' }],
  },
];
