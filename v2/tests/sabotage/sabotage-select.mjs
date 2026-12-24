// Sabotages for the runner's --changed-since (V634 (2), V281): each breaks one rule of which sabotages a change runs,
// and its test must go red.
const target = 'unit:tests/unit/checks/the-sabotage-runner-runs-only-what-a-change-touches.test.ts';
const shards = 'unit:tests/unit/checks/the-sharded-sabotage-jobs-run-every-sabotage-once.test.ts';
const lastLines = 'unit:tests/unit/checks/the-sabotage-runner-loses-no-last-line.test.ts';
const select = 'scripts/sabotage-select.mjs';
const runner = 'scripts/sabotage.mjs';

export const sabotages = [
  {
    name: 'selection-ignores-a-changed-spec',
    breaks: [target],
    expect: "> a change to one spec runs exactly that spec's sabotages",
    edits: [{ file: select, find: '    if (spec) {', replace: '    if (spec && false) {' }],
  },
  {
    name: 'selection-ignores-modules',
    breaks: [target],
    expect: "> a change in a module runs every sabotage of the specs that cover it, and no other spec's",
    edits: [{ file: select, find: '      for (const p of s.plants) {', replace: '      for (const p of []) {' }],
  },
  {
    name: 'selection-treats-a-loose-file-as-a-module',
    breaks: [target],
    expect: '> a file in no module runs only the sabotages that plant into it',
    edits: [{ file: select, find: '  return m ? m[0] : null;', replace: '  return m ? m[0] : file;' }],
  },
  {
    name: 'selection-misses-a-spec-helper',
    breaks: [target],
    expect: '> a helper a spec imports runs that spec',
    edits: [{ file: runner, find: '    uses.set(spec, [...seen]);', replace: '    uses.set(spec, []);' }],
  },
  {
    name: 'selection-runs-the-whole-file-for-a-new-sabotage',
    breaks: [target],
    expect: '> a new or edited sabotage runs itself alone, not the rest of its file',
    edits: [
      {
        file: runner,
        find: 'if (sourcePath(s) === src && before.get(s.name) !== s.fingerprint) edited.add(s.name);',
        replace: 'if (sourcePath(s) === src) edited.add(s.name);',
      },
    ],
  },
  {
    name: 'selection-says-nothing-when-nothing-runs',
    breaks: [target],
    expect: '> a change that touches nothing they cover runs none, and says so',
    edits: [
      {
        file: runner,
        find: ': nothing to run (v2/main runs the full set on every push).',
        replace: '.',
      },
    ],
  },
  {
    name: 'selection-forgets-ci-runs-everything',
    breaks: [target],
    expect: '> a change to the runner or CI runs every sabotage',
    edits: [{ file: select, find: "  '../.github/workflows/v2.yml',\n", replace: '' }],
  },
  // V729: the sharded sabotage jobs run every sabotage exactly once.
  {
    name: 'a-sabotage-shard-is-missing-from-the-matrix',
    breaks: [shards],
    expect: 'sabotage: one runner for each shard',
    edits: [
      {
        file: '../.github/workflows/v2.yml',
        find: '        shard: [1, 2]\n    steps:\n',
        replace: '        shard: [1]\n    steps:\n',
      },
    ],
  },
  {
    name: 'an-sql-shard-is-missing-from-the-matrix',
    breaks: [shards],
    expect: 'db-plain: one runner for each shard',
    edits: [
      {
        file: '../.github/workflows/v2.yml',
        find: '        shard: [1, 2]\n    services:\n',
        replace: '        shard: [1]\n    services:\n',
      },
    ],
  },
  {
    name: 'the-shards-leave-sabotages-out',
    breaks: [shards],
    expect: 'sabotage: together the shards run every sabotage once',
    edits: [{ file: runner, find: 'i % shards === shard - 1', replace: 'i % (shards + 1) === shard - 1' }],
  },
  // The runner's last lines: written whole when the log is a pipe, and the reds said once more at the very end.
  {
    name: 'the-runner-leaves-before-its-verdicts-are-written',
    breaks: [lastLines],
    expect: 'every verdict reaches a slow reader',
    edits: [{ file: runner, find: 'process.exitCode = failures ? 1 : 0;', replace: 'process.exit(failures ? 1 : 0);' }],
  },
  {
    name: 'the-runner-leaves-before-its-plan-is-written',
    breaks: [lastLines],
    expect: 'the whole plan reaches a slow reader',
    edits: [
      {
        file: runner,
        find: "await new Promise((done) => process.stdout.write('', () => done(undefined)));",
        replace: '',
      },
    ],
  },
  {
    name: 'the-runner-does-not-repeat-its-reds',
    breaks: [lastLines],
    expect: 'the red is said once more at the very end',
    edits: [
      { file: runner, find: 'if (failed.length) console.log', replace: 'if (failed.length > rows.length) console.log' },
    ],
  },
  // V556: only what failed proves a sabotage, and every sabotage runs in some job.
  {
    name: 'the-runner-reads-the-names-of-passing-tests',
    breaks: ['unit:tests/unit/checks/the-sabotage-runner-reads-only-what-failed.test.ts'],
    expect: 'a sabotage that proves nothing is a failure',
    edits: [{ file: runner, find: 'redPart(t, r.output).includes(s.expect)', replace: 'r.output.includes(s.expect)' }],
  },
  {
    name: 'a-sabotage-with-a-test-in-two-jobs',
    breaks: [shards],
    expect: 'the sabotages no job runs',
    edits: [
      {
        file: 'tests/sabotage/log-activity.mjs',
        find: "breaks: [UNIT],\n    expect: 'the line",
        replace: "breaks: [UNIT, 'e2e:tests/e2e/log-activity.spec.ts'],\n    expect: 'the line",
      },
    ],
  },
];
