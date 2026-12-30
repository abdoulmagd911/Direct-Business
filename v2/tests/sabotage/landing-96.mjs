// Landing 96 (24 Dec) — one live discount code per organisation per service (V471, V781, V782).
const UNIT = 'unit:tests/unit/codes/landing-96-a-codes-terms-are-typed-whole-and-read-by-day.test.tsx';
const E2E = 'e2e:tests/e2e/landing-96-one-code-per-service.alone.spec.ts';
const TERMS = 'src/modules/codes/screens/CodeTerms.tsx';

export const sabotages = [
  {
    name: 'l96-a-scope-is-saved-without-its-discount',
    breaks: [UNIT],
    expect: 'takes a scope only with its discount',
    edits: [{ file: TERMS, find: "      : 'partial';", replace: "      : 'none';" }],
  },
  {
    name: 'l96-the-import-calls-a-shared-service-unchecked',
    breaks: [UNIT],
    expect: 'says when the code shares a service',
    edits: [
      {
        file: 'src/modules/finance/screens/ImportRuleNotes.tsx',
        find: "s === 'ambiguous' || s === 'overlap' ? s",
        replace: "s === 'ambiguous' ? s",
      },
    ],
  },
  {
    name: 'l96-a-past-last-day-says-nothing',
    breaks: [UNIT],
    expect: 'warns when it takes days that have passed',
    edits: [{ file: TERMS, find: '!!day && day < now &&', replace: '!!day && day > now &&' }],
  },
  {
    name: 'l96-e2e-the-services-picked-are-not-sent',
    breaks: [E2E],
    expect: 'a code for another service is taken',
    edits: [
      {
        file: 'src/modules/partners/screens/record/RailDialogs.tsx',
        find: 'p_services: terms.services,',
        replace: 'p_services: [],',
      },
    ],
  },
];
