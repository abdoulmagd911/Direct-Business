// Sabotage for the faults found by the phone walk of Projects, Reports, the Vision board and Career (V895).
const LINES = 'src/modules/reports/screens/LinesDialog.tsx';
const breaks = ['unit:tests/unit/reports/a-line-that-cannot-be-kept-says-why.test.tsx'];
export const sabotages = [
  {
    name: 'a-report-line-without-words-is-dropped',
    breaks,
    expect: 'a line with a day and no words is not saved, and says so',
    edits: [
      {
        file: LINES,
        find: 'if (list.some((l) => wordless(l) || notADay(l))) return;',
        replace: 'if (list.some(notADay)) return;',
      },
    ],
  },
  {
    name: 'an-unread-day-in-a-report-says-nothing',
    breaks,
    expect: 'a day that cannot be read is not saved, and says how to write one',
    edits: [{ file: LINES, find: "error={tried && notADay(l) ? t('notADay') : undefined}", replace: '' }],
  },
  {
    name: 'the-vision-link-opens-the-top-of-targets',
    breaks: ['unit:tests/unit/vision/landing-74-the-vision-board-draws-what-it-was-given.test.tsx'],
    expect: 'href="/settings/performance#setting-vision.board"',
    edits: [{ file: 'src/modules/vision/screens/VisionBoard.tsx', find: '#setting-vision.board', replace: '' }],
  },
  {
    name: 'the-career-link-opens-the-top-of-targets',
    breaks: ['unit:tests/unit/career/landing-75-the-career-view-draws-what-it-was-given.test.tsx'],
    expect: 'href="/settings/performance#setting-career.view"',
    edits: [{ file: 'src/modules/career/screens/CareerView.tsx', find: '#setting-career.view', replace: '' }],
  },
];
