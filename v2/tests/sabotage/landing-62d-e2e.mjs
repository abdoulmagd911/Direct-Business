// Landing 62d (22 Dec) — the appraisal's set-up in the browser (tests/e2e/landing-62d-appraisal-setup.spec.ts).
const TREE = 'src/modules/appraisal/screens/setup/SetupTree.tsx';
const TEMPLATES = 'src/modules/appraisal/screens/setup/SetupTemplates.tsx';
const SCALES = 'src/modules/appraisal/screens/setup/SetupScales.tsx';
const E2E = 'e2e:tests/e2e/landing-62d-appraisal-setup.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l62d-an-empty-item-form-is-sent',
    breaks: [E2E],
    expect: 'an empty form is refused in words',
    edits: [
      {
        file: TREE,
        find: '    setTried(true);\n    if (bad.length === 0) onSave(nodeValues(f, isNew, fixed));',
        replace: '    onSave(nodeValues(f, isNew, fixed));',
      },
    ],
  },
  {
    name: 'e2e-l62d-move-up-moves-down',
    breaks: [E2E],
    expect: 'Move up puts it first',
    edits: [
      { file: TREE, find: "onClick={() => acts.move!(n, 'up')}", replace: "onClick={() => acts.move!(n, 'down')}" },
    ],
  },
  {
    name: 'e2e-l62d-hide-hides-nothing',
    breaks: [E2E],
    expect: 'a hidden section is marked',
    edits: [
      {
        file: TEMPLATES,
        find: 'p_values: { hidden: !n.hidden } as never,',
        replace: 'p_values: { hidden: n.hidden } as never,',
      },
    ],
  },
  {
    name: 'e2e-l62d-bands-that-overlap-can-be-saved',
    breaks: [E2E],
    expect: 'and Save is shut',
    edits: [
      {
        file: SCALES,
        find: 'disabled={problem !== null || (!changed && setup.bands_saved)}',
        replace: 'disabled={!changed && setup.bands_saved && problem === null}',
      },
    ],
  },
];
