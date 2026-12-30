// Landing 62e (the owner's orders of 22 Dec) — department KPIs kept by clicks. Each sabotage takes one promise back;
// the test named must go red for it.
const KPIS = 'src/modules/perf/kpis.ts';
const SCREEN = 'src/modules/perf/screens/PlanKpis.tsx';
const PLANS = 'src/modules/perf/screens/TargetsScreen.tsx';
const UNIT = 'unit:tests/unit/perf/landing-62e-department-kpis-are-kept-by-clicks.test.tsx';

export const sabotages = [
  {
    name: 'l62e-a-quarter-is-four-months-long',
    breaks: [UNIT],
    expect: '> puts each month in its quarter',
    edits: [{ file: KPIS, find: 'Math.floor((month - 1) / 3)', replace: 'Math.floor((month - 1) / 4)' }],
  },
  {
    name: 'l62e-a-deal-value-drifts-by-a-halala',
    breaks: [UNIT],
    expect: '> adds a KPI up by quarter and for the year, the deal value to the halala',
    edits: [
      {
        file: KPIS,
        find: 'Math.round(((a.value ?? 0) + m.value) * 100) / 100',
        replace: '(a.value ?? 0) + Math.floor(m.value)',
      },
    ],
  },
  {
    name: 'l62e-the-extra-ones-go-last',
    breaks: [UNIT],
    expect: '> previews how a count is spread: evenly, the extra ones first',
    edits: [{ file: KPIS, find: 'base + (i < extra ? 1 : 0)', replace: 'base + (i >= months - extra ? 1 : 0)' }],
  },
  {
    name: 'l62e-an-archived-category-is-offered-as-a-kpi',
    breaks: [UNIT],
    expect: '> offers the categories in use with no target as new KPIs, never an archived one',
    edits: [{ file: KPIS, find: 'all.filter((k) => !isKpi(k) && k.active)', replace: 'all.filter((k) => !isKpi(k))' }],
  },
  {
    name: 'l62e-everyone-holds-no-kpi',
    breaks: [UNIT],
    expect: '> says how many KPIs a person holds in the year, against the limit',
    edits: [
      {
        file: KPIS,
        find: 'read.held.find((h) => h.person_id === person)?.count ?? 0',
        replace: 'read.held.find((h) => h.person_id === null)?.count ?? 0',
      },
    ],
  },
  {
    name: 'l62e-the-year-may-be-left-empty',
    breaks: [UNIT],
    expect: '> takes an empty quarter as nothing, but needs a figure for the year',
    edits: [
      { file: KPIS, find: "if (c === '' && p === 'year') bad.push", replace: "if (c === '' && p === 'none') bad.push" },
    ],
  },
  {
    name: 'l62e-a-deal-value-is-checked-where-there-is-none',
    breaks: [UNIT],
    expect: '> does not check a deal value on a category that carries none',
    edits: [{ file: KPIS, find: "if (dealValue && v !== '' && !isValue(v))", replace: "if (v !== '' && !isValue(v))" }],
  },
  {
    name: 'l62e-every-quarter-is-sent-every-time',
    breaks: [UNIT],
    expect: '> sends only the quarters whose figures changed, and only the figure that changed',
    edits: [
      {
        file: KPIS,
        find: 'if (!typed && (!now || now[p].count !== count)) values.count = count;',
        replace: 'if (!typed) values.count = count;',
      },
    ],
  },
  {
    name: 'l62e-a-deal-value-is-sent-where-there-is-none',
    breaks: [UNIT],
    expect: '> sends every quarter that has a figure for a new KPI, and never a deal value the category does not carry',
    edits: [
      {
        file: KPIS,
        find: '    if (dealValue || typed) {\n      const value =',
        replace: '    if (true) {\n      const value =',
      },
    ],
  },
  {
    name: 'l62e-the-nearest-plan-is-the-oldest',
    breaks: [UNIT],
    expect: "> finds the department's nearest plan: the latest earlier year, else the earliest later one",
    edits: [
      {
        file: KPIS,
        find: 'return earlier[0] ?? later[0] ?? null;',
        replace: 'return earlier[earlier.length - 1] ?? later[0] ?? null;',
      },
    ],
  },
  {
    name: 'l62e-a-reader-is-offered-the-kpi-buttons',
    breaks: [UNIT],
    expect: '> offers nothing to change to a reader who may not edit',
    edits: [
      {
        file: SCREEN,
        find: '                {read.can_edit ? (\n                  <div className="flex shrink-0 items-center gap-1">',
        replace: '                {true ? (\n                  <div className="flex shrink-0 items-center gap-1">',
      },
    ],
  },
  {
    name: 'l62e-a-hidden-kpi-is-offered-hide-again',
    breaks: [UNIT],
    expect: '> marks a hidden KPI and offers Show for it, Hide for the others',
    edits: [
      {
        file: SCREEN,
        find: "data-kpi-act={k.hidden ? 'show' : 'hide'}",
        replace: "data-kpi-act={k.hidden ? 'hide' : 'hide'}",
      },
    ],
  },
  {
    name: 'l62e-add-a-kpi-is-offered-with-nothing-to-add',
    breaks: [UNIT],
    expect: '> greys Add a KPI and says why when every category in use is one already',
    edits: [{ file: SCREEN, find: 'disabled={free.length === 0}', replace: 'disabled={false}' }],
  },
  {
    name: 'l62e-a-new-plan-cannot-start-blank',
    breaks: [UNIT],
    expect: '> opens on a copy of the nearest plan, then any other plan, and always offers blank last',
    edits: [
      {
        file: PLANS,
        find: 'return [...(near ? [near.id] : [START_SEED]), ...others.map((p) => p.id), START_BLANK];',
        replace: 'return [...(near ? [near.id] : [START_SEED]), ...others.map((p) => p.id)];',
      },
    ],
  },
  {
    name: 'l62e-the-plans-list-hides-the-status',
    breaks: [UNIT],
    expect: '> shows each plan in the list with its status and how many KPIs it has',
    edits: [{ file: PLANS, find: '{statusTone[p.status] ? (', replace: '{statusTone[p.status] && false ? (' }],
  },
];
