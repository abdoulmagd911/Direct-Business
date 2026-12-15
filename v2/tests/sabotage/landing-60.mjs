// Landing 60 (15 Dec, the owner's yes) · a plan is a draft, in force or closed, and each KPI has a Responsible: the
// plan screen shows the status with the one button that moves it on, lists each KPI with a place for its Responsible,
// and KPI pace says when a draft plan's targets are left out. Each sabotage takes one of those back; the test named
// must go red for it.
const PLAN = 'src/modules/perf/screens/PlanDetailScreen.tsx';
const PACE = 'src/modules/perf/screens/KpiPace.tsx';
const AR = 'messages/ar.json';
const UNIT = 'unit:tests/unit/perf/landing-60-a-plan-has-a-status-and-each-kpi-a-responsible.test.tsx';

export const sabotages = [
  {
    name: 'l60-the-status-button-is-not-marked',
    breaks: [UNIT],
    expect: '> shows a draft in words, says what that means for pace, and offers Activate',
    edits: [{ file: PLAN, find: '            data-plan-status-button={statusAction}\n', replace: '' }],
  },
  {
    name: 'l60-a-draft-says-nothing-of-pace',
    breaks: [UNIT],
    expect: '> shows a draft in words, says what that means for pace, and offers Activate',
    edits: [
      {
        file: PLAN,
        find: "            {t(`settings.targets.statusHelp.${plan.status as 'draft' | 'active' | 'closed'}`)}",
        replace: '            {null}',
      },
    ],
  },
  {
    name: 'l60-a-closed-plan-offers-close-again',
    breaks: [UNIT],
    expect: '> shows a closed plan and offers Reopen',
    edits: [
      {
        file: PLAN,
        find: "plan.status === 'draft' ? 'activate' : plan.status === 'active' ? 'close' : 'reopen';",
        replace: "plan.status === 'draft' ? 'activate' : 'close';",
      },
    ],
  },
  {
    name: 'l60-every-category-is-a-kpi-for-the-responsible',
    breaks: [UNIT],
    expect: '> lists each KPI — each category with a target — and no other',
    edits: [
      {
        file: PLAN,
        find: 'const kpiCategories = active.filter((c) => targets.some((x) => x.category_id === c.id));',
        replace: 'const kpiCategories = active;',
      },
    ],
  },
  {
    name: 'l60-no-kpi-yet-says-nothing',
    breaks: [UNIT],
    expect: '> says so when there is no KPI yet',
    edits: [
      {
        file: PLAN,
        find: '<DataState kind="empty" message={t(\'settings.targets.responsibleNone\')} />',
        replace: '<p />',
      },
    ],
  },
  {
    name: 'l60-an-empty-month-does-not-say-it-is-a-draft',
    breaks: [UNIT],
    expect: '> names the count in the empty month, and offers an admin the way to activate',
    edits: [
      {
        file: PACE,
        find: "message={answer.draft_hidden > 0 ? t('emptyDraft', { count: answer.draft_hidden }) : t('empty')}",
        replace: "message={t('empty')}",
      },
    ],
  },
  {
    name: 'l60-the-arabic-status-word-changes',
    breaks: [UNIT],
    expect: '> reads the status, its buttons and the Responsible in Arabic words',
    edits: [{ file: AR, find: '"active": "سارية"', replace: '"active": "نشطة"' }],
  },
];
