// Landing 62c (the owner's order of 22 Dec) — the appraisal's screens. Each sabotage takes one promise back; the test
// named must go red for it.
const RECORD = 'src/modules/appraisal/screens/AppraisalRecord.tsx';
const LIST = 'src/modules/appraisal/screens/AppraisalScoring.tsx';
const SCORING = 'src/modules/appraisal/scoring.ts';
const UNIT =
  'unit:tests/unit/appraisal/landing-62c-the-appraisal-screens-offer-each-reader-only-their-own-step.test.tsx';

export const sabotages = [
  {
    name: 'l62c-a-part-filled-column-counts-as-a-score',
    breaks: [UNIT],
    expect: '> treats a part-filled column as no score yet, and gives a gap only between two whole scores',
    edits: [
      {
        file: SCORING,
        find: 'r.final_pct_locked ?? (r.manager_missing === 0 ? r.manager_pct : null)',
        replace: 'r.final_pct_locked ?? r.manager_pct',
      },
    ],
  },
  {
    name: 'l62c-a-cleared-target-is-sent-as-nothing',
    breaks: [UNIT],
    expect: '> sends only what was typed',
    edits: [{ file: SCORING, find: "if (key !== 'target') out[key] = null;", replace: 'out[key] = null;' }],
  },
  {
    name: 'l62c-the-hr-file-runs-a-formula',
    breaks: [UNIT],
    expect: '> writes the HR file with one column for each section, and no cell that a spreadsheet would run',
    edits: [
      { file: SCORING, find: "if (typeof v === 'string' && /^[=+\\-@\\t\\r]/.test(s)) s = `'${s}`;", replace: '' },
    ],
  },
  {
    name: 'l62c-the-hr-file-says-the-day-in-london',
    breaks: [UNIT],
    expect: '> writes the HR file with one column for each section, and no cell that a spreadsheet would run',
    edits: [{ file: SCORING, find: 'riyadhDay(new Date(r.locked_at))', replace: 'r.locked_at.slice(0, 10)' }],
  },
  {
    name: 'l62c-the-manager-column-always-shows',
    breaks: [UNIT],
    expect: '> gives the person their own column to fill in the self step, and no manager column',
    edits: [{ file: RECORD, find: 'const showManager = a.manager !== null;', replace: 'const showManager = true;' }],
  },
  {
    name: 'l62c-the-self-column-is-always-open',
    breaks: [UNIT],
    expect: '> offers nothing the database did not allow',
    edits: [
      {
        file: RECORD,
        find: "const can = which === 'self' ? a.can.self : a.can.manager;",
        replace: "const can = which === 'self' ? true : a.can.manager;",
      },
    ],
  },
  {
    name: 'l62c-the-lock-is-offered-to-whoever-reads',
    breaks: [UNIT],
    expect: '> offers the acknowledgement to the person and the lock to the evaluator, never both',
    edits: [{ file: RECORD, find: '            {a.can.lock ? (', replace: '            {true ? (' }],
  },
  {
    name: 'l62c-an-empty-column-reads-as-zero',
    breaks: [UNIT],
    expect: '> says a column with nothing in it has no score, and what a part-filled one still misses',
    edits: [{ file: RECORD, find: "(missing >= items ? '—' : pct(n))", replace: '(pct(n))' }],
  },
  {
    name: 'l62c-start-is-offered-for-any-cycle',
    breaks: [UNIT],
    expect:
      '> lists who is not started, with Start only in their own cycle, and the HR file only once something is locked',
    edits: [
      {
        file: LIST,
        find: 'const waiting = home.startable.filter((s) => s.cycle_id === cycle);',
        replace: 'const waiting = home.startable;',
      },
    ],
  },
  {
    name: 'l62c-the-lock-stays-open-with-items-unscored',
    breaks: [UNIT],
    expect: '> keeps the acknowledgement and the lock shut while an item has no manager score, and says why',
    edits: [
      {
        file: RECORD,
        find: "disabled={busy || blocked} onClick={() => setAsk('lock')}",
        replace: "disabled={busy} onClick={() => setAsk('lock')}",
      },
    ],
  },
  {
    name: 'l62c-a-person-with-no-manager-is-offered-start',
    breaks: [UNIT],
    expect: '> says in plain words why a person with no manager cannot be started, and where to set one',
    edits: [{ file: LIST, find: '    s.has_manager ? (\n      <Button', replace: '    true ? (\n      <Button' }],
  },
  {
    name: 'l62c-an-item-earns-its-weight-not-its-share',
    breaks: [UNIT],
    expect: '> gives each node its share of the whole, and the points a % earns of it',
    edits: [
      {
        file: SCORING,
        find: 'out.set(node.id, sum > 0 ? (base * node.weight) / sum : 0);',
        replace: 'out.set(node.id, node.weight);',
      },
    ],
  },
];
