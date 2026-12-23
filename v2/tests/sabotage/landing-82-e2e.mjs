// Landing 82 in the browser: each promise broken in the code behind it, and its own browser test turns red.
const WHOSE = 'e2e:tests/e2e/landing-82-whose-figure-it-is.spec.ts';
const BACK = 'e2e:tests/e2e/landing-82-the-way-back.spec.ts';
const HEADER = 'e2e:tests/e2e/landing-82-one-appraisal-header.spec.ts';
const HISTORY = 'e2e:tests/e2e/landing-82-a-records-own-history.spec.ts';
const ARABIC = 'e2e:tests/e2e/landing-82-arabic.alone.spec.ts';

export const sabotages = [
  {
    // promise 1: the Reports page drops whose its total is on the way from the database
    name: 'l82-e2e-reports-does-not-say-whose',
    breaks: [WHOSE],
    expect: 'Reports says it is the team’s',
    edits: [{ file: 'src/app/(app)/reports/summary/page.tsx', find: 'whose = p.whose;', replace: 'whose = null;' }],
  },
  {
    // promise 1: a numbered report shows its bare number again
    name: 'l82-e2e-a-numbered-report-shows-a-bare-number',
    breaks: [WHOSE],
    expect: 'a numbered report says it is the department’s',
    edits: [
      {
        file: 'src/modules/reports/screens/Sheet.tsx',
        find: "return <Count n={s.data.total} of={t('department')} />;",
        replace: 'return <Count n={s.data.total} />;',
      },
    ],
  },
  {
    // promise 2: the closed set-up says Appraisal is closed, as it did
    name: 'l82-e2e-the-set-up-says-appraisal-is-closed',
    breaks: [BACK],
    expect: '/appraisal/setup names what is closed',
    edits: [
      {
        file: 'src/app/(app)/appraisal/setup/page.tsx',
        find: "const setUp = t('pages.appraisal.setup.whole');",
        replace: 'const setUp = what;',
      },
    ],
  },
  {
    // promise 2: the refusal offers no way back
    name: 'l82-e2e-a-refusal-has-no-way-back',
    breaks: [BACK],
    expect: 'offers the way back',
    edits: [
      {
        file: 'src/ui/DataState.tsx',
        find: "data-no-access-back={back ? '' : undefined}",
        replace: 'data-no-access-back={undefined}',
      },
    ],
  },
  {
    // promise 3: the Scoring tab says "My appraisal" over "Appraisal" again
    name: 'l82-e2e-appraisal-is-printed-twice',
    breaks: [HEADER],
    expect: 'Appraisal is not said twice',
    edits: [
      {
        file: 'src/modules/appraisal/screens/AppraisalScoring.tsx',
        find: 'name(me.full_name_en, me.full_name_ar)}',
        replace: "t('mine')}",
      },
    ],
  },
  {
    // promise 4: a line forgets the record it lives on
    name: 'l82-e2e-a-history-line-opens-nothing',
    breaks: [HISTORY],
    expect: 'line opens',
    edits: [{ file: 'src/ui/record/history.ts', find: 'home: c.home ?? { entity, id },', replace: 'home: null,' }],
  },
  {
    // promise 4: the names the database sent are dropped, and the dash is back
    name: 'l82-e2e-a-history-shows-a-dash',
    breaks: [HISTORY],
    expect: 'the changed type is named, never a dash',
    edits: [
      {
        file: 'src/ui/record/history.ts',
        find: 'row.names = { ...row.names, ...c.names };',
        replace: 'row.names = {};',
      },
    ],
  },
  {
    // promise 4: the What filter reads "Identifier" again
    name: 'l82-e2e-a-technical-word-is-back',
    breaks: [HISTORY],
    expect: 'toHaveCount',
    edits: [{ file: 'messages/en.json', find: '"identifier": "ID or code"', replace: '"identifier": "Identifier"' }],
  },
  {
    // every promise in Arabic: the department's word is lost
    name: 'l82-e2e-arabic-says-the-wrong-owner',
    breaks: [ARABIC],
    expect: 'whose it is, in Arabic',
    edits: [
      {
        file: 'messages/ar.json',
        find: '"team": "فريقي",\n    "no_team"',
        replace: '"team": "إدارتي",\n    "no_team"',
      },
    ],
  },
];
