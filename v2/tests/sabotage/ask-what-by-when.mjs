// V761 (tracker row 41) — each break must turn tests/e2e/ask-what-by-when.spec.ts red.
const E2E = 'e2e:tests/e2e/ask-what-by-when.spec.ts';
const COMMENTS = 'src/ui/record/Comments.tsx';

export const sabotages = [
  {
    name: 'e2e-ask-my-day-does-not-say-what-is-asked',
    breaks: [E2E],
    expect: 'My day says what is asked for',
    edits: [
      {
        file: 'src/modules/my-day/screens/MyDay.tsx',
        find: "import { AskMarks } from '@/ui/record/Comments';",
        replace: 'const AskMarks = (p: { ask: unknown; locale: string }) => (p ? null : null);',
      },
    ],
  },
  {
    name: 'e2e-ask-the-yes-and-no-are-not-offered',
    breaks: [E2E],
    expect: 'a decision is not sent without Yes or No',
    edits: [
      {
        file: COMMENTS,
        find: "if (c.yes_no && yes === null) return setAnswerError(t('record.comments.yesNoRequired'));",
        replace: '',
      },
    ],
  },
  {
    name: 'e2e-ask-the-day-is-not-sent',
    breaks: [E2E],
    expect: 'and by when',
    edits: [
      {
        file: COMMENTS,
        find: 'const by = asked ? answerBy : undefined;',
        replace: 'const by = undefined as string | undefined;',
      },
    ],
  },
  {
    name: 'e2e-ask-the-box-does-not-say-who-sees-it',
    breaks: [E2E],
    expect: 'the box says who will see it before it is sent',
    edits: [
      {
        file: COMMENTS,
        find: "t(namedOnly ? 'record.comments.askSeenNamed' : 'record.comments.askSeen')",
        replace: "t('record.comments.askSeen')",
      },
    ],
  },
  {
    name: 'e2e-ask-no-answer-yet-is-not-shown',
    breaks: [E2E],
    expect: 'the asker is told no answer came',
    edits: [{ file: COMMENTS, find: 'open && ask.no_answer ? (', replace: 'open && !ask ? (' }],
  },
];
