// Landing 75 (V673) — the Career view on the screen. Each sabotage takes one promise back; the test named must go red
// for it. The database's side is in supabase/tests/sabotage (CRV-01), the browser's in landing-75-e2e.mjs.
const UNIT = 'unit:tests/unit/career/landing-75-the-career-view-draws-what-it-was-given.test.tsx';
const SCREEN = 'src/modules/career/screens/CareerView.tsx';

export const sabotages = [
  {
    name: 'l75-a-cycle-with-no-result-hides-its-step',
    breaks: [UNIT],
    expect: '> a cycle with a result shows it; one without says so and names its step',
    edits: [{ file: SCREEN, find: '{tc(`pages.appraisal.step.${c.step}`)}', replace: '' }],
  },
  {
    name: 'l75-the-company-kpis-open-on-the-oldest-cycle',
    breaks: [UNIT],
    expect: '> the company KPIs open on the newest cycle',
    edits: [{ file: SCREEN, find: "useState(offered.at(-1)?.id ?? '')", replace: "useState(offered.at(0)?.id ?? '')" }],
  },
  {
    name: 'l75-a-lower-is-better-figure-reads-as-a-share',
    breaks: [UNIT],
    expect: '> a strength says its figure in words that fit how it is scored',
    edits: [
      {
        file: SCREEN,
        find: "s.direction === 'lower' ? t('line.against', figures) : t('line.of', figures)",
        replace: "t('line.of', figures)",
      },
    ],
  },
  {
    name: 'l75-no-result-yet-reads-as-no-strength',
    breaks: [UNIT],
    expect: '> says why there is no strength: none reached the score, or no result yet',
    edits: [{ file: SCREEN, find: "{of ? t('noStrengths') : t('noStrengthsYet')}", replace: "{t('noStrengths')}" }],
  },
  {
    name: 'l75-everyone-gets-the-way-to-change-the-view',
    breaks: [UNIT],
    expect: '> names who may read it, and offers other people only where there are some',
    edits: [{ file: SCREEN, find: '{view.can_edit ? (', replace: '{(true as boolean) ? (' }],
  },
];
