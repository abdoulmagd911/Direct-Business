// Landing 62f (V570 to V573) — a KPI typed once a month. Each sabotage takes one promise back; the test named must go red.
const KPIS = 'src/modules/perf/kpis.ts';
const RESULT = 'src/modules/perf/result.ts';
const PACE = 'src/modules/perf/pace.ts';
const SCREEN = 'src/modules/perf/screens/KpiPace.tsx';
const UNIT = 'unit:tests/unit/perf/landing-62f-a-typed-kpi.test.tsx';

export const sabotages = [
  {
    name: 'l62f-an-average-is-added-up',
    breaks: [UNIT],
    expect: '> reads a quarter as its months combine, and a target of 0 is a target',
    edits: [{ file: KPIS, find: "combine === 'sum' ? total / 100 :", replace: 'total ? total / 100 :' }],
  },
  {
    name: 'l62f-a-percentage-may-be-added-up',
    breaks: [UNIT],
    expect: '> a percentage is never added up',
    edits: [{ file: KPIS, find: "unit === 'percent' ? ['average', 'latest'] :", replace: '' }],
  },
  {
    name: 'l62f-a-typed-target-sends-a-count',
    breaks: [UNIT],
    expect: '> sends its value and never a count',
    edits: [{ file: KPIS, find: 'if (!typed && (!now ||', replace: 'if ((!now ||' }],
  },
  {
    name: 'l62f-an-emptied-result-is-sent-as-zero',
    breaks: [UNIT],
    expect: '> an emptied result is refused, never sent as 0',
    edits: [
      { file: RESULT, find: 'if (!VALUE.test(plain(f.value)))', replace: "if (!VALUE.test(plain(f.value) || '0'))" },
    ],
  },
  {
    name: 'l62f-a-final-result-asks-no-reason',
    breaks: [UNIT],
    expect: '> asks for a reason for Final and for a month in an issued report, and not otherwise',
    edits: [{ file: RESULT, find: 'return f.final || (held?.final ?? false) || issued;', replace: 'return issued;' }],
  },
  {
    name: 'l62f-an-untyped-month-reads-as-zero',
    breaks: [UNIT],
    expect: 'a figure is written in its unit, and one nobody typed is a dash',
    edits: [{ file: PACE, find: "if (v === null) return '—';", replace: 'if (v === null) v = 0;' }],
  },
  {
    name: 'l62f-a-reader-is-offered-the-form',
    breaks: [UNIT],
    expect: '> a typed month shows its day and state, and a reader has no way to change it',
    edits: [{ file: SCREEN, find: '{row.can_type ? (', replace: '{row ? (' }],
  },
];
