// Tracker row 182 (V891) — how the steps of an appraisal read on the screens. Each sabotage takes one promise back.
const SCORING = 'src/modules/appraisal/scoring.ts';
const SETUP = 'src/modules/appraisal/setup.ts';
const TIMELINE = 'src/ui/record/ActivityTimeline.tsx';
const UNIT = 'unit:tests/unit/appraisal/the-steps-of-an-appraisal-read-as-the-admin-set-them.test.tsx';

export const sabotages = [
  {
    name: 'steps-career-keeps-the-first-name',
    breaks: ['unit:tests/unit/career/landing-75-the-career-view-draws-what-it-was-given.test.tsx'],
    expect: 'the step by the name its cycle gave it',
    edits: [
      { file: 'src/modules/career/screens/CareerView.tsx', find: '    own ? (locale', replace: '    null ? (locale' },
    ],
  },
  {
    name: 'steps-vision-keeps-the-first-name',
    breaks: ['unit:tests/unit/vision/landing-74-the-vision-board-draws-what-it-was-given.test.tsx'],
    expect: 'by the name its cycle gave it',
    edits: [{ file: 'src/modules/vision/screens/VisionBoard.tsx', find: '{appraisal.step_name ?', replace: '{null ?' }],
  },
  {
    name: 'steps-an-appraisal-stands-on-a-step-not-drawn',
    breaks: [UNIT],
    expect: '> leave a hidden one out, but never the one an appraisal stands on',
    edits: [{ file: SCORING, find: '!s.hidden || at.includes(s.step)', replace: '!s.hidden' }],
  },
  {
    name: 'steps-the-arabic-name-is-not-read',
    breaks: [UNIT],
    expect: '> are named in the reader’s language',
    edits: [{ file: SCORING, find: "(locale === 'ar' ? s.title_ar : s.title_en)", replace: 's.title_en' }],
  },
  {
    name: 'steps-a-name-of-any-length-is-sent',
    breaks: [UNIT],
    expect: '> need both names and a real day',
    edits: [{ file: SETUP, find: "s.trim() !== '' && s.trim().length <= 40", replace: "s.trim() !== ''" }],
  },
  {
    name: 'steps-the-log-keeps-the-first-name',
    breaks: [UNIT],
    expect: '> are said in the log by the name their own cycle gave them',
    edits: [
      {
        file: TIMELINE,
        find: '`${valueIn(r, f, before)} → ${valueIn(r, f, after)}`',
        replace: '`${valueWords(f, before)} → ${valueWords(f, after)}`',
      },
    ],
  },
];
