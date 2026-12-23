// Landing 62e (22 Dec) — department KPIs kept by clicks, in the browser (tests/e2e/landing-62e-department-kpis.spec.ts).
const SCREEN = 'src/modules/perf/screens/PlanKpis.tsx';
const PLANS = 'src/modules/perf/screens/TargetsScreen.tsx';
const E2E = 'e2e:tests/e2e/landing-62e-department-kpis.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l62e-the-year-is-sent-as-the-first-quarter',
    breaks: [E2E],
    expect: 'the year holds the figure typed',
    edits: [{ file: SCREEN, find: 'p_period: w.period,', replace: "p_period: w.period === 'year' ? 'q1' : w.period," }],
  },
  {
    name: 'e2e-l62e-hide-hides-nothing',
    breaks: [E2E],
    expect: 'a hidden KPI is marked',
    edits: [{ file: SCREEN, find: 'p_hidden: !k.hidden }', replace: 'p_hidden: k.hidden }' }],
  },
  {
    name: 'e2e-l62e-a-copy-leaves-the-targets-behind',
    breaks: [E2E],
    expect: 'the copy has the KPI',
    edits: [
      {
        file: PLANS,
        find: '{ targets: withTargets, responsibles: withResponsibles }',
        replace: '{ targets: false, responsibles: withResponsibles }',
      },
    ],
  },
  {
    name: 'e2e-l62e-a-blank-plan-copies-the-nearest-one',
    breaks: [E2E],
    expect: 'a blank plan has no category',
    edits: [{ file: PLANS, find: '(from === START_SEED\n', replace: '(from === START_SEED || from === START_BLANK\n' }],
  },
];
