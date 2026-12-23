// Landing 76 (V700 to V702) — the Pipeline's sums and rules apart from the screen: each sabotage takes one back; the
// test named must go red for it. The database's side is in supabase/tests/sabotage (PIPE-01 to PIPE-11).
const UNIT = 'unit:tests/unit/pipeline/landing-76-the-boards-sums.test.ts';
const BOARD = 'src/modules/pipeline/board.ts';

export const sabotages = [
  {
    name: 'l76-a-lost-card-never-came-anywhere',
    breaks: [UNIT],
    expect: 'a lost card still counts for the stages it went through',
    edits: [{ file: BOARD, find: 'at.get(c.reached) ?? 0', replace: 'at.get(c.stage_id) ?? 0' }],
  },
  {
    name: 'l76-the-funnel-draws-a-hidden-stage',
    breaks: [UNIT],
    expect: 'a hidden stage is not drawn',
    edits: [{ file: BOARD, find: 'const shown = flow.filter((s) => s.shown);', replace: 'const shown = flow;' }],
  },
  {
    name: 'l76-the-funnel-forgets-the-field-its-value-comes-from',
    breaks: [UNIT],
    expect: 'the value comes from the field the board names',
    edits: [{ file: BOARD, find: 'value: sumOf(here, board.value_field),', replace: "value: sumOf(here, 'value')," }],
  },
  {
    name: 'l76-a-won-card-reads-overdue',
    breaks: [UNIT],
    expect: 'a won card is never overdue',
    edits: [{ file: BOARD, find: '!!c.due && c.due < today && !closed(c);', replace: '!!c.due && c.due < today;' }],
  },
  {
    name: 'l76-a-card-goes-back-without-a-word',
    breaks: [UNIT],
    expect: 'forward asks nothing, back asks why',
    edits: [{ file: BOARD, find: '    note: back,', replace: '    note: false,' }],
  },
  {
    name: 'l76-a-save-sends-every-field',
    breaks: [UNIT],
    expect: 'sends only what was changed',
    edits: [{ file: BOARD, find: "    if (v === (was[f.key] ?? '')) continue;\n", replace: '' }],
  },
  {
    name: 'l76-a-stage-with-cards-looks-removable',
    breaks: [UNIT],
    expect: 'a stage with cards, or one the app needs, is held',
    edits: [{ file: BOARD, find: "s.cards > 0 ? 'cards' : null;", replace: 'null;' }],
  },
];
