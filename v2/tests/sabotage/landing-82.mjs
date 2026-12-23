// Landing 82 · a record's own History (V733). The database's four are supabase/tests/sabotage/*.sql, by ACH-16 and
// HIST-05; the browser's are landing-82-e2e.mjs.
const HISTORY = 'unit:tests/unit/record/landing-82-a-records-history-keeps-homes-and-names.test.ts';
const REPORT = 'unit:tests/unit/reports/landing-79-the-numbered-reports.test.ts';

export const sabotages = [
  {
    name: 'l82-a-report-file-has-a-bare-number',
    breaks: [REPORT],
    expect: 'the achievements leave as the department’s, with their number',
    edits: [
      { file: 'src/modules/reports/export/outline.ts', find: "`${t('department')} ${s.data.total}`,", replace: '' },
    ],
  },
  {
    name: 'l82-only-the-last-change-names-its-records',
    breaks: [HISTORY],
    expect: 'keeps the row that changed, its home and every name of the request',
    edits: [
      {
        file: 'src/ui/record/history.ts',
        find: 'row.names = { ...row.names, ...c.names };',
        replace: 'row.names = { ...c.names };',
      },
    ],
  },
  {
    name: 'l82-a-follow-up-opens-nothing',
    breaks: [HISTORY],
    expect: 'a change with no home of its own opens the record',
    edits: [
      { file: 'src/ui/record/history.ts', find: 'home: c.home ?? { entity, id },', replace: 'home: c.home ?? null,' },
    ],
  },
  {
    name: 'l82-a-kind-of-record-is-technical',
    breaks: [HISTORY],
    expect: 'no kind of record has a technical name',
    edits: [{ file: 'messages/en.json', find: '"identifier": "ID or code"', replace: '"identifier": "Identifier"' }],
  },
];
