// V841, V842 — a number is read one way or refused. Each sabotage takes one promise back; the test named must go red.
const TEST = 'unit:tests/unit/numbers/a-number-read-two-ways-is-refused.test.ts';
const READ = 'src/core/numbers/read.ts';
const RESULT = 'src/modules/perf/result.ts';
const FILE = 'src/modules/partners/load/read-file.ts';
const MONEY = 'src/modules/imports/money.ts';

export const sabotages = [
  {
    name: 'an-unreadable-transaction-amount-goes-in-empty',
    breaks: [TEST],
    expect: '> a transaction whose amount is written and cannot be read is held',
    edits: [
      { file: 'src/modules/imports/normalise.ts', find: 'if (amount === null && written) {', replace: 'if (false) {' },
    ],
  },
  {
    name: 'an-unseen-mark-spoils-a-number',
    breaks: [TEST],
    expect: '> is read with the unseen direction marks',
    edits: [{ file: READ, find: "s.replace(TURNS, '')", replace: 's' }],
  },
  {
    name: 'a-typed-comma-is-dropped',
    breaks: [TEST],
    expect: '> is refused by every form, never sent as another number',
    edits: [{ file: READ, find: 'exec(latin(typed).trim())', replace: "exec(latin(typed).replace(/,/g, '').trim())" }],
  },
  {
    name: 'a-kpi-result-drops-its-comma',
    breaks: [TEST],
    expect: '> a KPI result of 12,5 is refused in words',
    edits: [
      { file: RESULT, find: 'readNumber(v) ?? v.trim()', replace: "readNumber(v) ?? v.replace(/,/g, '').trim()" },
    ],
  },
  {
    name: 'a-tiny-amount-keeps-its-exponent',
    breaks: [TEST],
    expect: '> a tiny amount in a spreadsheet stays tiny',
    edits: [{ file: FILE, find: 'if (power === undefined) return digits!;', replace: 'return raw;' }],
  },
  {
    name: 'a-files-words-are-glued-into-a-number',
    breaks: [TEST],
    expect: '> is a problem of its row when it is not one number',
    edits: [
      { file: MONEY, find: 'plainMoney(signed[2]!)', replace: "plainMoney(signed[2]!.replace(/[^\\d.,]/g, ''))" },
    ],
  },
  {
    name: 'a-plan-target-is-a-browser-number-box',
    breaks: ['e2e:tests/e2e/settings-targets-and-go-live.spec.ts'],
    expect: 'the comma stays on screen',
    edits: [
      {
        file: 'src/modules/perf/screens/PlanDetailScreen.tsx',
        find: '                  inputMode="numeric"',
        replace: '                  type="number"',
      },
    ],
  },
];
