// V585 — an address that is no record's id is Not found on each record page that reads by id, never "the server did not
// answer".
const E2E = 'e2e:tests/e2e/a-record-that-does-not-exist-answers-404.spec.ts';
const UNIT = 'unit:tests/unit/db/an-address-that-is-no-record-id.test.ts';
const find = 'recordIdOrNotFound(id);\n';

export const sabotages = [
  {
    name: 'any-text-passes-as-a-record-id',
    breaks: [UNIT],
    expect: 'is Not found',
    edits: [{ file: 'src/core/db/record-id.ts', find: '  if (!RECORD_ID.test(id)) notFound();\n', replace: '' }],
  },
  {
    name: 'an-organisation-page-reads-any-text',
    breaks: [E2E],
    expect: '/partners/DK-P-9999 answers 404',
    edits: [{ file: 'src/modules/partners/screens/record-page.tsx', find, replace: '' }],
  },
  {
    name: 'an-achievement-page-reads-any-text',
    breaks: [E2E],
    expect: '/kpis/achievements/ACH-1999-0001 answers 404',
    edits: [{ file: 'src/app/(app)/kpis/achievements/[id]/page.tsx', find, replace: '' }],
  },
  {
    name: 'a-plan-page-reads-any-text',
    breaks: [E2E],
    expect: '/settings/performance/no-such-plan answers 404',
    edits: [{ file: 'src/app/(app)/settings/performance/[id]/page.tsx', find, replace: '' }],
  },
];
