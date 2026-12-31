// Landing 62c (22 Dec) — the appraisal's screens in the browser (tests/e2e/landing-62c-appraisal-screens.spec.ts).
const RECORD = 'src/modules/appraisal/screens/AppraisalRecord.tsx';
const SCORING = 'src/modules/appraisal/scoring.ts';
const E2E = 'e2e:tests/e2e/landing-62c-appraisal-screens.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l62c-a-typed-word-is-not-flagged',
    breaks: [E2E],
    expect: 'a value that is not a number is refused before it is sent, and its section is opened',
    edits: [{ file: RECORD, find: '    setBad(wrong);', replace: '    setBad([]);' }],
  },
  {
    name: 'e2e-l62c-the-step-moves-with-unsaved-changes',
    breaks: [E2E],
    expect: 'the step does not move while changes are unsaved',
    edits: [
      {
        file: RECORD,
        find: "disabled={dirty || busy}\n                onClick={() => setAsk('next')}",
        replace: "disabled={busy}\n                onClick={() => setAsk('next')}",
      },
    ],
  },
  {
    name: 'e2e-l62c-the-gap-is-the-wrong-way-round',
    breaks: [E2E],
    expect: 'and their gap',
    edits: [{ file: SCORING, find: '(r.manager - r.self)', replace: '(r.self - r.manager)' }],
  },
  {
    // the fault of 31 Dec: the table was wider than a phone, and its Manager column was cut off
    name: 'e2e-l62c-the-manager-column-is-cut-off-on-a-phone',
    breaks: [E2E],
    expect: 'the Manager column of the result is read without pushing the table',
    edits: [
      {
        file: RECORD,
        find: 'className="w-full text-start text-sm" data-appraisal-sections',
        replace: 'className="w-full min-w-[320px] text-start text-sm" data-appraisal-sections',
      },
    ],
  },
];
