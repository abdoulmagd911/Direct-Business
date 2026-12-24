// Arabic figures drawn as they are written, and boxes that stay on a phone (the QA of Landings 75 to 84).
const UNIT = 'unit:tests/unit/words/arabic-figures-stay-in-order.test.tsx';
const E2E = 'e2e:tests/e2e/arabic-figures-read-the-right-way-round.alone.spec.ts';
const AR = 'messages/ar.json';
const FIGURES = 'grades, percentages and years are drawn as they are written';
const SAVES = 'a card, a project, a report line and an arrangement are there after a reload';
const one = (name, breaks, expect, file, find, replace) => ({
  name,
  breaks: [breaks],
  expect,
  edits: [{ file, find, replace }],
});

export const sabotages = [
  one(
    'ar-an-eastern-digit-in-a-message',
    UNIT,
    'every digit is 0 to 9',
    AR,
    '"رقم من 0 إلى 100"',
    '"رقم من ٠ إلى ١٠٠"',
  ),
  one(
    'ar-the-riyal-is-written-two-ways',
    UNIT,
    'the riyal is one word on every screen',
    AR,
    '"sar": "{amount} ريال",\n      "editStages"',
    '"sar": "{amount} ر.س",\n      "editStages"',
  ),
  one(
    'ar-a-percentage-loses-its-own-run',
    UNIT,
    'a percentage filled in stands in its own run',
    AR,
    '"الحد الأقصى \\u2066{n}%\\u2069"',
    '"الحد الأقصى {n}%"',
  ),
  one(
    'ar-a-band-is-read-from-its-end',
    UNIT,
    'a grade band is read from its start to its end',
    'src/modules/settings/words.ts',
    "'label', 'from_pct', 'to_pct'",
    "'label', 'to_pct', 'from_pct'",
  ),
  one(
    'ar-the-top-bar-keeps-the-english-name',
    UNIT,
    'the top bar goes by the Arabic name in Arabic',
    'src/ui/person.ts',
    "const ar = locale === 'ar' ?",
    "const ar = locale === 'xx' ?",
  ),
  one(
    'e2e-ar-a-grade-is-drawn-backwards',
    E2E,
    FIGURES,
    'src/modules/career/screens/CareerView.tsx',
    '<bdi>{c.result.grade}</bdi>',
    '<>{c.result.grade}</>',
  ),
  one(
    'e2e-ar-a-starting-grade-is-drawn-backwards',
    E2E,
    FIGURES,
    'src/modules/appraisal/screens/setup/SetupScales.tsx',
    '<bdi>{b.label}</bdi>',
    '<>{b.label}</>',
  ),
  one(
    'e2e-ar-a-score-card-grade-is-drawn-backwards',
    E2E,
    FIGURES,
    'src/modules/appraisal/screens/AppraisalScoring.tsx',
    '{got.grade ? <bdi>{got.grade}</bdi> : ',
    '{got.grade ? <>{got.grade}</> : ',
  ),
  one(
    'e2e-ar-a-grade-is-typed-backwards',
    E2E,
    FIGURES,
    'src/modules/appraisal/screens/setup/SetupScales.tsx',
    '                    dir="auto"\n                    maxLength={40}\n                    value={r.label}',
    '                    maxLength={40}\n                    value={r.label}',
  ),
  one(
    'ar-a-logged-grade-is-drawn-backwards',
    'unit:tests/unit/shell/the-shared-diff-renderer-reads-values-in-words.test.ts',
    'a grade in an Arabic line stands in its own run',
    'src/ui/record/diff-words.ts',
    'return inItsOwnRun(v, locale);',
    'return v;',
  ),
  one(
    'e2e-ar-the-set-up-tabs-run-off-a-phone',
    E2E,
    FIGURES,
    'src/modules/appraisal/screens/AppraisalBanner.tsx',
    'flex max-w-full shrink-0 flex-wrap',
    'flex shrink-0',
  ),
  one(
    'e2e-ar-a-new-card-is-not-sent',
    E2E,
    SAVES,
    'src/modules/pipeline/screens/CardSheet.tsx',
    'if (card && !dirty) return onClose();',
    'if (!card || !dirty) return onClose();',
  ),
];
