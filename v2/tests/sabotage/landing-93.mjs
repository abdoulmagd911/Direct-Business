// Landing 93 (24 Dec) — the HR number, and an appraisal item tied to an achievement category (V750 to V752).
const UNIT =
  'unit:tests/unit/appraisal/landing-93-an-item-shows-what-it-counted-and-the-hr-file-has-the-number.test.tsx';
const E2E = 'e2e:tests/e2e/landing-93-hr-number-and-item-category.alone.spec.ts';

export const sabotages = [
  {
    name: 'l93-the-hr-file-forgets-the-number',
    breaks: [UNIT],
    expect: 'is the first column of the HR file',
    edits: [{ file: 'src/modules/appraisal/scoring.ts', find: '      r.hr_number,\n', replace: '      null,\n' }],
  },
  {
    name: 'l93-a-cycles-item-does-not-send-its-tie',
    breaks: [UNIT],
    expect: 'sends the tie, and its removal',
    edits: [
      {
        file: 'src/modules/appraisal/setup.ts',
        find: '    out.category = f.category;\n',
        replace: '    if (!fixed) out.category = f.category;\n',
      },
    ],
  },
  {
    name: 'l93-an-item-links-to-nothing',
    breaks: [UNIT],
    expect: 'with the way to them only when there are some',
    edits: [
      {
        file: 'src/modules/appraisal/screens/AppraisalRecord.tsx',
        find: '{tied.count > 0 ? (',
        replace: '{tied.count >= 0 ? (',
      },
    ],
  },
  {
    name: 'e2e-l93-a-locked-cycle-offers-the-corporate-figure',
    breaks: [E2E],
    expect: 'nor its corporate figure',
    edits: [
      {
        file: 'src/modules/appraisal/screens/setup/SetupCycles.tsx',
        find: '                          c.locked === 0\n                            ? (n) =>\n                                setCorp',
        replace:
          '                          c.locked >= 0\n                            ? (n) =>\n                                setCorp',
      },
    ],
  },
  {
    name: 'l93-a-locked-points-table-is-offered-for-edit',
    breaks: [UNIT],
    expect: 'says so and offers no edit',
    edits: [{ file: 'src/modules/appraisal/screens/setup/SetupScales.tsx', find: '{!x.locked ? (', replace: '{x ? (' }],
  },
  {
    name: 'e2e-l93-a-locked-cycle-offers-its-dates',
    breaks: [E2E],
    expect: 'its name, dates and pass mark may not',
    edits: [
      {
        file: 'src/modules/appraisal/screens/setup/SetupCycles.tsx',
        find: 'kept: c.locked > 0,',
        replace: 'kept: false,',
      },
    ],
  },
];
