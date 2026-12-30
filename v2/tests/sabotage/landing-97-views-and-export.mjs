// Landing 97 — a list saved to a file (tests/unit/export/…) and the saved views of four more pages
// (tests/e2e/landing-97-views-and-export.spec.ts).
const UNIT = 'unit:tests/unit/export/a-list-is-saved-whole-to-a-file.test.ts';
const E2E = 'e2e:tests/e2e/landing-97-views-and-export.spec.ts';
const SHEET = 'src/core/export/sheet.ts';
const LOG = 'src/modules/settings/activity-export.ts';
const BUTTON = 'src/ui/ExportButton.tsx';
const one = (name, breaks, expect, file, find, replace) => ({
  name: `l97-${name}`,
  breaks: [breaks],
  expect,
  edits: [{ file, find, replace }],
});

export const sabotages = [
  one(
    'a-list-stops-at-its-first-page',
    UNIT,
    'holds all 1,001 rows',
    SHEET,
    'offset === 0 || offset < total',
    'offset === 0',
  ),
  one(
    'a-missing-row-is-not-noticed',
    UNIT,
    'refused when it still does not add up',
    SHEET,
    'if (found.size === total) return',
    'if (total >= 0) return',
  ),
  one('a-formula-runs', UNIT, 'formulas as text', SHEET, "/^[=+\\-@\\t\\r]/.test(v) ? `'${v}` : v", 'v'),
  one('arabic-opens-garbled', UNIT, 'opens as Arabic', SHEET, "'\\uFEFF' +", "'' +"),
  one(
    'everything-leaves-the-past-work-out',
    UNIT,
    'everything is every task and the past work',
    'src/modules/tasks/export.ts',
    "readTasks({ scope: 'all', past_work: true })",
    'Promise.resolve([])',
  ),
  one(
    'everything-leaves-the-archived-out',
    UNIT,
    'everything takes the archived ones too',
    'src/modules/partners/export.ts',
    '{ side, include_archived: true }',
    '{ side }',
  ),
  one('the-log-forgets-half-of-its-cursor', UNIT, 'reads the whole log', LOG, ', p_before_id: last.request_id', ''),
  one(
    'an-undone-change-does-not-say-so',
    UNIT,
    'reads the whole log',
    'src/ui/record/history.ts',
    'r.undone ?? undone_by != null',
    'r.undone',
  ),
  one(
    'the-ledger-file-runs-a-formula',
    UNIT,
    'keeps a name that looks like a formula as text',
    'src/modules/finance/ledger.ts',
    "s = `'${s}`;",
    's = `${s}`;',
  ),
  one(
    'the-choice-of-rows-is-ignored',
    E2E,
    'this view, then every board',
    BUTTON,
    '() => void save(false)',
    '() => void save(true)',
  ),
  one(
    'a-saved-view-does-not-say-it-is-open',
    E2E,
    'a filter is kept as a view',
    'src/modules/perf/types.ts',
    "if (f.view) q.set('view', f.view);",
    '',
  ),
  one('a-failed-read-says-nothing', E2E, 'saves no file, and says so', BUTTON, "toast.failed(t('failed'));", ''),
];
