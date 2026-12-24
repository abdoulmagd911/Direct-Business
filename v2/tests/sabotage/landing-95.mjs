// Landing 95 (24 Dec) — past achievements pasted on Achievements (V780).
const UNIT =
  'unit:tests/unit/achievements/landing-95-a-paste-of-past-achievements-is-offered-and-says-what-is-wrong.test.tsx';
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
    name: 'l95-e2e-the-categories-stay-this-years',
    breaks: [E2E],
    expect: "the report's year has no plan",
    edits: [{ file: PANEL, find: 'if (y !== year) void', replace: 'if (y > 2999) void' }],
  },
  {
    name: 'l95-e2e-a-likely-repeat-is-not-named',
    breaks: [E2E],
    expect: 'the likely repeat is named',
    edits: [{ file: PANEL, find: 'setRepeats(mayRepeatOf(r, request.rows));', replace: 'setRepeats([]);' }],
  },
];
