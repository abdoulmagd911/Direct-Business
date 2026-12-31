// Landing 77 (V706 to V709) — Projects' sums and rules apart from the screen: each sabotage takes one back; the test
// named must go red for it. The database's side is in supabase/tests/sabotage (PRJ-02 to PRJ-04).
const UNIT = 'unit:tests/unit/projects/landing-77-the-projects-sums.test.ts';
const FILE = 'src/modules/projects/project.ts';
const MENU = 'unit:tests/unit/shell/the-menu-shows-a-page-where-the-person-can-open-it.test.ts';

export const sabotages = [
  {
    name: 'l77-a-finished-project-reads-late',
    breaks: [UNIT],
    expect: 'a finished project is never late',
    edits: [
      { file: FILE, find: 'isOpen(p) && !!p.due_on && p.due_on < today;', replace: '!!p.due_on && p.due_on < today;' },
    ],
  },
  {
    name: 'l77-open-counts-finished-work',
    breaks: [UNIT],
    expect: 'Open leaves out finished work',
    edits: [
      {
        file: FILE,
        find: "p.category !== 'done' && p.category !== 'cancelled';",
        replace: "p.category !== 'cancelled';",
      },
    ],
  },
  {
    name: 'l77-an-added-number-orders-as-a-word',
    breaks: [UNIT],
    expect: 'orders a date, a number and a status by what they are',
    edits: [{ file: FILE, find: "else if (c.kind === 'number')", replace: "else if (c.kind === 'link')" }],
  },
  {
    name: 'l77-the-form-sends-what-was-not-changed',
    breaks: [UNIT],
    expect: 'sends only what was changed',
    edits: [{ file: FILE, find: "(fresh ? '' : (was[k] ?? '').trim())", replace: "('')" }],
  },
  {
    name: 'l77-a-partner-is-forgotten-in-the-kind-of-work',
    breaks: [UNIT],
    expect: 'a project with a partner is client work',
    edits: [{ file: FILE, find: "now.partner_id ? 'client' : 'internal'", replace: "'internal'" }],
  },
  {
    name: 'l77-the-last-status-for-work-under-way-is-hidden',
    breaks: [UNIT],
    expect: 'refuses a blank name, a list without choices, no status for work under way',
    edits: [
      {
        file: FILE,
        find: "for (const category of ['active', 'done'] as const)",
        replace: "for (const category of ['done'] as const)",
      },
    ],
  },
  {
    name: 'l77-files-are-left-out-of-the-activity',
    breaks: [UNIT],
    expect: 'has its files among it, newest first',
    edits: [
      { file: FILE, find: 'return [...p.activity, ...added]', replace: 'return [...p.activity, ...added.slice(0, 0)]' },
    ],
  },
  {
    name: 'l77-projects-takes-finances-place-on-the-phone-bar',
    breaks: [MENU],
    expect: 'gives a page its own entry when the page it stands under is closed',
    edits: [
      {
        file: 'src/modules/projects/module.ts',
        find: "tier: 'manage', barSkip: true, tabOf: 'tasks' }",
        replace: "tier: 'manage', tabOf: 'tasks' }",
      },
    ],
  },
];
