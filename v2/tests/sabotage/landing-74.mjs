// Landing 74 (V672) — the Vision board on the screen. Each sabotage takes one promise back; the test named must go red
// for it. The database's side is in supabase/tests/sabotage (VBD-01), the browser's in landing-74-e2e.mjs.
const UNIT = 'unit:tests/unit/vision/landing-74-the-vision-board-draws-what-it-was-given.test.tsx';
const SCREEN = 'src/modules/vision/screens/VisionBoard.tsx';

export const sabotages = [
  {
    name: 'l74-a-list-ignores-its-number-of-lines',
    breaks: [UNIT],
    expect: '> cuts a list at its row’s number of lines',
    edits: [{ file: SCREEN, find: 'a.kpis.slice(0, block.rows).map', replace: 'a.kpis.map' }],
  },
  {
    name: 'l74-a-figure-not-entered-reads-as-nought',
    breaks: [UNIT],
    expect: '> cuts a list at its row’s number of lines, and a figure not entered reads as a dash',
    edits: [{ file: SCREEN, find: "(x === null ? '—' :", replace: "(x === null ? '0%' :" }],
  },
  {
    name: 'l74-everyone-gets-the-way-to-change-the-board',
    breaks: [UNIT],
    expect: '> gives the way to change it only to a person who may',
    edits: [{ file: SCREEN, find: '{board.can_edit ? (', replace: '{(true as boolean) ? (' }],
  },
  {
    name: 'l74-a-link-to-a-page-the-reader-may-not-open',
    breaks: [UNIT],
    expect: '> gives a column the link to its page, and none where the reader may not open it',
    edits: [
      {
        file: 'src/modules/vision/types.ts',
        find: "type === 'column_department' && b.links.kpi_pace",
        replace: "type === 'column_department'",
      },
    ],
  },
  {
    name: 'l74-a-hidden-row-is-not-marked-in-settings',
    breaks: [UNIT],
    expect: '> reads as the names of its rows, a hidden one marked',
    edits: [
      {
        file: 'src/modules/settings/words.ts',
        find: "return r.shown ? name : t('settings.setting.rowHidden', { name });",
        replace: 'return name;',
      },
    ],
  },
  {
    name: 'l74-the-boxes-of-a-row-come-in-any-order',
    breaks: [UNIT],
    expect: '> the boxes of a row read what it is, its names, then the rest',
    edits: [
      {
        file: 'src/modules/settings/screens/SchemaEditor.tsx',
        find: 'Object.entries(properties).sort(([a], [b]) => at(a) - at(b));',
        replace: 'Object.entries(properties).sort(() => at("")*0);',
      },
    ],
  },
];
