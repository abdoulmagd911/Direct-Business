// Landing 62 (the owner's yes, 15 Dec) — the appraisal's evidence view. Each sabotage takes one promise back; the test
// named must go red for it.
const SCREEN = 'src/modules/appraisal/screens/AppraisalEvidence.tsx';
const TYPES = 'src/modules/appraisal/types.ts';
const AR = 'messages/ar.json';
const UNIT = 'unit:tests/unit/appraisal/landing-62-the-appraisal-shows-a-persons-evidence-for-a-cycle.test.tsx';

export const sabotages = [
  {
    name: 'l62-the-department-work-comes-first',
    breaks: [UNIT],
    expect: '> puts the personal sections first and the department’s work last, each category once',
    edits: [
      {
        file: TYPES,
        find: '    if (a.section === null) return 1;\n    if (b.section === null) return -1;',
        replace: '    if (a.section === null) return -1;\n    if (b.section === null) return 1;',
      },
    ],
  },
  {
    name: 'l62-a-personal-category-with-no-section-gets-a-section-of-its-own',
    breaks: [UNIT],
    expect: '> keeps a personal category that names no section with the department’s work',
    edits: [
      {
        file: TYPES,
        find: "const section = r.scope === 'personal' ? r.section : null;",
        replace: "const section = r.scope === 'personal' ? (r.section ?? 'NONE') : null;",
      },
    ],
  },
  {
    name: 'l62-an-uncounted-achievement-does-not-say-why',
    breaks: [UNIT],
    expect: '> marks what does not count, and why',
    edits: [{ file: SCREEN, find: "{t('notCountedNoDate')}", replace: "{t('noDate')}" }],
  },
  {
    name: 'l62-every-achievement-is-a-link',
    breaks: [UNIT],
    expect: '> links an achievement only when the reader may open it',
    edits: [{ file: SCREEN, find: '{r.linkable && opens ? (', replace: '{true ? (' }],
  },
  {
    name: 'l62-the-choice-of-person-always-shows',
    breaks: [UNIT],
    expect: '> offers the choice of person only to someone who has more than themselves to choose',
    edits: [{ file: SCREEN, find: '{choosable ? (', replace: '{true ? (' }],
  },
  {
    name: 'l62-the-kpi-table-hides-the-persons-share',
    breaks: [UNIT],
    expect: '> puts the department’s KPI beside the evidence, with the person’s share',
    edits: [{ file: SCREEN, find: "{t('kpiMine')}", replace: "{t('kpiActual')}" }],
  },
  {
    name: 'l62-the-arabic-flag-changes',
    breaks: [UNIT],
    expect: '> reads in Arabic',
    edits: [
      { file: AR, find: '"notCountedNoDate": "غير محتسب: بلا تاريخ"', replace: '"notCountedNoDate": "غير محتسب"' },
    ],
  },
];
