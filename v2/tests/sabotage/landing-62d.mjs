// Landing 62d (the owner's orders of 22 Dec) — the appraisal's set-up by clicks. Each sabotage takes one promise back;
// the test named must go red for it.
const SETUP = 'src/modules/appraisal/setup.ts';
const CYCLES = 'src/modules/appraisal/screens/setup/SetupCycles.tsx';
const SCALES = 'src/modules/appraisal/screens/setup/SetupScales.tsx';
const TREE = 'src/modules/appraisal/screens/setup/SetupTree.tsx';
const TABS = 'src/modules/appraisal/screens/AppraisalTabs.tsx';
const EDITOR = 'src/modules/settings/screens/SchemaEditor.tsx';
const UNIT = 'unit:tests/unit/appraisal/landing-62d-the-appraisal-set-up-is-read-back-and-changed-by-clicks.test.tsx';

export const sabotages = [
  {
    name: 'l62d-an-empty-points-form-names-one-box',
    breaks: [UNIT],
    expect: '> names every box of a points table that cannot be sent',
    edits: [
      {
        file: SETUP,
        find: "if (nameEn.trim() === '') bad.push('name_en');",
        replace: "if (nameEn.trim() === '' && bad.length === 0) bad.push('name_en');",
      },
    ],
  },
  {
    name: 'l62d-what-is-under-a-hidden-node-looks-kept',
    breaks: [UNIT],
    expect: '> marks what is under a hidden node as left out with it',
    edits: [{ file: SETUP, find: 'const gone = parentOut || node.hidden;', replace: 'const gone = node.hidden;' }],
  },
  {
    name: 'l62d-a-hidden-section-is-added-up',
    breaks: [UNIT],
    expect: '> adds up the sections without the hidden ones',
    edits: [{ file: SETUP, find: "n.kind === 'section' && !n.hidden", replace: "n.kind === 'section'" }],
  },
  {
    name: 'l62d-a-node-is-offered-itself-as-parent',
    breaks: [UNIT],
    expect: '> offers a node only the parents it may sit under, never itself or what is under it',
    edits: [{ file: SETUP, find: '!below.has(n.id) && (kind', replace: '(kind' }],
  },
  {
    name: 'l62d-a-cap-under-100-is-sent',
    breaks: [UNIT],
    expect: '> names the boxes that cannot be sent',
    edits: [{ file: SETUP, find: 'Number(f.cap_pct) < 100', replace: 'Number(f.cap_pct) < 0' }],
  },
  {
    name: 'l62d-a-cycle-item-sends-its-scoring-rule',
    breaks: [UNIT],
    expect: "> sends only what may still be corrected for a cycle's item",
    edits: [{ file: SETUP, find: 'if (fixed) return out;', replace: '' }],
  },
  {
    name: 'l62d-two-bands-run-into-each-other',
    breaks: [UNIT],
    expect: '> says why a list of grade bands does not hold together',
    edits: [{ file: SETUP, find: 'band.from <= before.to', replace: 'false' }],
  },
  {
    name: 'l62d-the-lowest-band-starts-above-zero',
    breaks: [UNIT],
    expect: '> says why a list of grade bands does not hold together',
    edits: [{ file: SETUP, find: 'before === null && band.from !== 0', replace: 'false' }],
  },
  {
    name: 'l62d-a-new-cycle-lands-on-a-year-already-covered',
    breaks: [UNIT],
    expect: '> starts a new cycle at 1 April to 31 March of the first appraisal year not yet covered',
    edits: [{ file: SETUP, find: 'while (taken.has(`${year}-04-01`)) year += 1;', replace: '' }],
  },
  {
    name: 'l62d-the-appraisal-year-starts-in-january',
    breaks: [UNIT],
    expect: '> starts a new cycle at 1 April to 31 March of the first appraisal year not yet covered',
    edits: [{ file: SETUP, find: "today.slice(5) >= '04-01' ? y : y - 1", replace: 'y' }],
  },
  {
    name: 'l62d-a-started-cycle-is-offered-refresh-and-remove',
    breaks: [UNIT],
    expect: '> offers to take the template again or remove a cycle only while nobody is started',
    edits: [{ file: CYCLES, find: 'const free = c.appraisals === 0;', replace: 'const free = true;' }],
  },
  {
    name: 'l62d-a-cycle-opens-with-no-template',
    breaks: [UNIT],
    expect: '> keeps Open a cycle shut, with the reason, while there is no template',
    edits: [{ file: CYCLES, find: 'disabled={setup.templates.length === 0}', replace: 'disabled={false}' }],
  },
  {
    name: 'l62d-a-points-table-in-use-offers-remove',
    breaks: [UNIT],
    expect: '> reads a points table back and keeps Remove shut while an item is scored by it',
    edits: [{ file: SCALES, find: 'disabled={x.used > 0}', replace: 'disabled={false}' }],
  },
  {
    name: 'l62d-broken-bands-can-be-saved',
    breaks: [UNIT],
    expect: '> keeps Save shut, with the reason in words, while the bands do not hold together',
    edits: [
      {
        file: SCALES,
        find: 'disabled={problem !== null || (!changed && setup.bands_saved)}',
        replace: 'disabled={!changed && setup.bands_saved}',
      },
    ],
  },
  {
    name: 'l62d-settings-is-offered-to-someone-who-cannot-change-them',
    breaks: [UNIT],
    expect: '> reads the starting values back, and sends an admin to Settings to change them',
    edits: [{ file: SCALES, find: '{s.can_edit ? (', replace: '{s ? (' }],
  },
  {
    name: 'l62d-set-up-is-in-everyones-tab-row',
    breaks: [UNIT],
    expect: '> is in the tab row only for a person with Full on Appraisal',
    edits: [{ file: TABS, find: "...(admin || value === 'setup' ? [", replace: '...(value ? [' }],
  },
  {
    name: 'l62d-the-first-node-is-offered-move-up',
    breaks: [UNIT],
    expect: '> offers every node edit, move, hide and remove, with the moves shut at the ends',
    edits: [{ file: TREE, find: 'disabled={busy || first}', replace: 'disabled={busy}' }],
  },
  {
    name: 'l62d-a-hidden-node-is-offered-hide-again',
    breaks: [UNIT],
    expect: '> marks a hidden node, and what is under it, as left out',
    edits: [{ file: TREE, find: "data-setup-act={n.hidden ? 'show' : 'hide'}", replace: "data-setup-act={'hide'}" }],
  },
  {
    name: 'l62d-anything-is-added-under-anything',
    breaks: [UNIT],
    expect: '> offers to add under a node only what may sit there',
    edits: [
      { file: TREE, find: 'kindsUnder(n.kind).map((k) => (', replace: "(['group', 'item'] as const).map((k) => (" },
    ],
  },
  {
    name: 'l62d-a-list-of-rows-is-edited-as-lines-of-text',
    breaks: [UNIT],
    expect: '> is edited as rows of boxes, one row per entry, never as lines of text',
    edits: [
      {
        file: EDITOR,
        find: "schema.type === 'array' && schema.items?.type === 'object' && schema.items.properties",
        replace: "schema.type === 'never' && schema.items?.type === 'object' && schema.items.properties",
      },
    ],
  },
  {
    name: 'l62d-a-full-list-takes-another-row',
    breaks: [UNIT],
    expect: '> adds a row until the list is full',
    edits: [{ file: EDITOR, find: 'disabled={full}', replace: 'disabled={false}' }],
  },
];
