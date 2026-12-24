// Landing 95 (24 Dec) — past achievements pasted on Achievements (V780).
const UNIT =
  'unit:tests/unit/achievements/landing-95-a-paste-of-past-achievements-is-offered-and-says-what-is-wrong.test.tsx';
const CATEGORIES =
  'unit:tests/unit/achievements/landing-95-the-categories-are-those-of-the-report-chosen-last.test.tsx';
const E2E = 'e2e:tests/e2e/landing-95-paste-past-achievements.alone.spec.ts';
const PANEL = 'src/modules/perf/screens/PastAchievements.tsx';

export const sabotages = [
  {
    name: 'l95-a-refusal-names-no-row',
    breaks: [UNIT],
    expect: 'reads the row a refusal names',
    edits: [
      { file: 'src/modules/perf/backfill.ts', find: 'row: Number(plain[1]), detail', replace: 'row: null, detail' },
    ],
  },
  {
    name: 'l95-the-empty-list-leads-nowhere-for-the-paste',
    breaks: [UNIT],
    expect: 'has the button, and the empty state leads to it',
    edits: [
      {
        file: 'src/modules/perf/screens/AchievementList.tsx',
        find: `href="/kpis/achievements/past" className="text-accent-ink`,
        replace: `href="/tasks?view=past" className="text-accent-ink`,
      },
    ],
  },
  {
    name: 'l95-no-team-names-nobody',
    breaks: [UNIT],
    expect: 'asks someone with Full and no team for one person',
    edits: [{ file: PANEL, find: 'forOthers && !owners.offerDefault;', replace: 'false && !owners.offerDefault;' }],
  },
  {
    name: 'l95-the-year-last-loaded-is-asked-again',
    breaks: [CATEGORIES],
    expect: 'keeps the categories of the report chosen last',
    edits: [{ file: PANEL, find: 'if (y !== wantedYear.current) void', replace: 'if (y !== year) void' }],
  },
  {
    name: 'l95-a-lost-answer-is-a-year-without-a-plan',
    breaks: [CATEGORIES],
    expect: 'says the categories could not be loaded',
    edits: [{ file: PANEL, find: '.catch(() => null)) as unknown', replace: '.catch(() => [])) as unknown' }],
  },
  {
    name: 'l95-a-failed-first-read-is-no-plan',
    breaks: [CATEGORIES],
    expect: 'a failed first read is not a year without a plan',
    edits: [{ file: PANEL, find: 'useState(first === null)', replace: 'useState(false)' }],
  },
  {
    name: 'l95-a-typed-kpi-takes-a-pasted-row',
    breaks: [CATEGORIES],
    expect: 'offers no KPI that is typed each month',
    edits: [
      { file: 'src/modules/perf/backfill.ts', find: "c.active && c.kpi_source !== 'typed')", replace: 'c.active)' },
    ],
  },
  {
    name: 'l95-e2e-the-categories-stay-this-years',
    breaks: [E2E],
    expect: "the report's year has no plan",
    edits: [{ file: PANEL, find: 'if (y !== wantedYear.current) void', replace: 'if (y > 2999) void' }],
  },
  {
    name: 'l95-e2e-a-likely-repeat-is-not-named',
    breaks: [E2E],
    expect: 'the likely repeat is named',
    edits: [{ file: PANEL, find: 'setRepeats(mayRepeatOf(r, request.rows));', replace: 'setRepeats([]);' }],
  },
];
