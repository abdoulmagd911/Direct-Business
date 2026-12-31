// Tracker row 196 (V900): a person's Appraisal tab, and the log's line for a locked appraisal.
const UNIT = 'unit:tests/unit/appraisal/a-persons-page-lists-their-appraisals.test.tsx';
const E2E = 'e2e:tests/e2e/a-persons-page-lists-their-appraisals.spec.ts';

export const sabotages = [
  {
    name: 'row-196-the-log-shows-the-kept-copies',
    breaks: [UNIT],
    expect: '> leaves out the copies kept for the machine, in Activity and in History',
    edits: [
      {
        file: 'src/ui/record/history.ts',
        find: "new Set(['result_locked', 'evidence_locked'])",
        replace: "new Set([''])",
      },
    ],
  },
  {
    name: 'row-196-a-locked-appraisal-without-its-result',
    breaks: [UNIT],
    expect: '> says the result and the grade of a locked one',
    edits: [
      {
        file: 'src/modules/appraisal/screens/PersonAppraisals.tsx',
        find: '{r.final_pct_locked !== null ? (',
        replace: '{false ? (',
      },
    ],
  },
  {
    name: 'e2e-row-196-a-colleague-is-offered-the-tab',
    breaks: [E2E],
    expect: 'a colleague is offered no Appraisal tab',
    edits: [
      {
        file: 'src/app/(app)/people/[id]/page.tsx',
        find: '(admin || me.person.id === id || person.manager_id === me.person.id) && ',
        replace: '',
      },
    ],
  },
];
