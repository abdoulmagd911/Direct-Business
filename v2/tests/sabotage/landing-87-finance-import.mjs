// Landing 87 (Finance, 23 Dec 2026): what the import does with an invoice that no longer counts (V541) and with one
// another organisation already has (V542). Each sabotage takes back one promise, and the test named must go red for it.
const NORMALISE = 'src/modules/imports/normalise.ts';
const PREVIEW = 'src/modules/imports/preview.ts';
const APPLY = 'src/modules/imports/apply.ts';
const MONEY = 'src/modules/imports/money.ts';
const ELSEWHERE = 'src/modules/imports/elsewhere.ts';
const NOTES = 'src/modules/finance/screens/ImportRuleNotes.tsx';
const STATUS = 'unit:tests/unit/imports/landing-87-an-invoice-cancelled-after-it-was-paid-stops-counting.test.ts';
const ONE = 'unit:tests/unit/imports/landing-87-one-invoice-sits-under-one-organisation.test.ts';
const SAID = 'unit:tests/unit/finance/landing-32-the-import-preview-says-what-will-not-count.test.tsx';

export const sabotages = [
  {
    name: 'a-cancelled-stored-invoice-is-only-held',
    breaks: [STATUS],
    expect: 'stops counting when it is now Cancelled',
    edits: [
      {
        file: NORMALISE,
        find: "...(verdict.outcome === 'ignored' && !waiting ? { row: record } : {}),",
        replace: '',
      },
    ],
  },
  {
    name: 'a-cancelled-invoice-is-sent-as-a-new-row',
    breaks: [STATUS],
    expect: 'stops counting when it is now Cancelled',
    edits: [
      {
        file: APPLY,
        find: '...(only ? { only_stored: true, reason: only.reason } : {}),',
        replace: '',
      },
    ],
  },
  {
    name: 'the-preview-lets-an-older-file-win',
    breaks: [STATUS],
    expect: 'leaves a paid invoice paid when the file read is from before it was paid',
    edits: [
      {
        file: MONEY,
        find: 'if (Number.isNaN(a) || Number.isNaN(b) || a >= b) return false;',
        replace: 'if (Number.isNaN(a) || Number.isNaN(b) || a >= b || a < b) return false;',
      },
    ],
  },
  {
    name: 'a-group-says-one-rows-riyals',
    breaks: [STATUS],
    expect: 'takes every transaction that carries its number out, and says the sum',
    edits: [
      {
        file: PREVIEW,
        find: '(match.transaction_ref === null ? e === match : e.transaction_ref !== null),',
        replace: 'e === match,',
      },
    ],
  },
  {
    name: 'an-invoice-another-organisation-has-is-shown-as-new',
    breaks: [ONE],
    expect: 'holds the row another organisation has, names it, and sends only the other one',
    edits: [{ file: ELSEWHERE, find: 'if (!f) return true;', replace: 'if (!f || f) return true;' }],
  },
  {
    name: 'a-failed-look-elsewhere-passes-for-nothing-found',
    breaks: [ONE],
    expect: 'never takes a failed read for nothing found',
    edits: [
      {
        file: ELSEWHERE,
        find: 'if (!Array.isArray(answer)) return null;',
        replace: 'if (!Array.isArray(answer)) return [];',
      },
    ],
  },
  {
    name: 'the-riyals-that-stop-counting-are-not-said',
    breaks: [SAID],
    expect: 'says how many stored invoices are no longer fully paid, and their sum',
    edits: [{ file: NOTES, find: 'if (leaving.count === 0) return null;', replace: 'if (leaving) return null;' }],
  },
];
