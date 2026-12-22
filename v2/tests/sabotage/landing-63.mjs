// Landing 63 (the fix plan of 2 Dec 2026, A1–A4) · Finance entry integrity: an amount is never below zero unless the
// setting says so; an expense is cost and never part of the total; the partner is picked and said; a saved invoice
// opens to be changed or removed, and an edit sends only what changed. Each sabotage takes one of those back; the test
// named must go red for it.
const FORM = 'src/modules/finance/invoice-form.ts';
const SCREEN = 'src/modules/finance/screens/NewInvoice.tsx';
const UNIT = 'unit:tests/unit/finance/landing-63-finance-entry-integrity.test.tsx';

export const sabotages = [
  {
    name: 'l63-a-negative-price-passes-the-form',
    breaks: [UNIT],
    expect: '> a price of −500 is refused in its own box, before anything is sent',
    edits: [
      {
        file: FORM,
        find: "  const below = (a: number | null | 'invalid') => typeof a === 'number' && a < 0 && !rules.negativeAmounts;",
        replace: "  const below = (a: number | null | 'invalid') => a === 'invalid' && rules.negativeAmounts;",
      },
    ],
  },
  {
    name: 'l63-the-negative-setting-is-ignored',
    breaks: [UNIT],
    expect: '> the setting opens it, and nothing else does',
    edits: [
      {
        file: FORM,
        find: "typeof a === 'number' && a < 0 && !rules.negativeAmounts;",
        replace: "typeof a === 'number' && a < 0 && rules !== null;",
      },
    ],
  },
  {
    name: 'l63-an-expense-is-added-to-the-total',
    breaks: [UNIT],
    expect:
      '> a line of 500 and an approved expense of 200: the total is 500 and the expense is 200 beside it — never 700',
    edits: [
      {
        file: FORM,
        find: '    total,\n    lines,\n    hasLines,',
        replace: '    total: total === null ? null : total + approved,\n    lines,\n    hasLines,',
      },
    ],
  },
  {
    name: 'l63-a-waiting-expense-is-cost',
    breaks: [UNIT],
    expect: '> an expense still waiting is shown apart and is in no cost; a rejected one is in nothing',
    edits: [
      {
        file: FORM,
        find: "    if (['approved', 'issued'].includes(maps)) approved += typeof a === 'number' ? a : 0;",
        replace: "    if (!['cancelled', 'rejected'].includes(maps)) approved += typeof a === 'number' ? a : 0;",
      },
    ],
  },
  {
    name: 'l63-an-edit-sends-everything',
    breaks: [UNIT],
    expect: '> nothing changed sends nothing',
    edits: [
      {
        file: FORM,
        find: '    if (JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)) out[k] = after[k] ?? null;',
        replace: '    out[k] = after[k] ?? null;',
      },
    ],
  },
  {
    name: 'l63-an-edit-sends-the-number',
    breaks: [UNIT],
    expect: '> the number and the kind are never sent',
    edits: [
      {
        file: FORM,
        find: "invoiceFields(after, lists), ['ref', 'kind']);",
        replace: 'invoiceFields(after, lists), []);',
      },
    ],
  },
  {
    name: 'l63-no-partner-is-not-said',
    breaks: [UNIT],
    expect: '> with no partner picked, the form says the invoice goes under "No partner"',
    edits: [
      { file: SCREEN, find: "                  : t('finance.new.partnerNone')}", replace: "                  : ''}" },
    ],
  },
  {
    name: 'l63-the-edit-screen-removes-nothing',
    breaks: [UNIT],
    expect: '> Remove asks for the reason first and archives the invoice through the row door',
    edits: [
      {
        file: SCREEN,
        find: '              onClick={() => setRemoving(true)}',
        replace: '              onClick={() => undefined}',
      },
    ],
  },
  {
    name: 'l63-opening-an-invoice-fills-a-client-id-in',
    breaks: [UNIT],
    expect: '> opening a saved invoice changes nothing by itself: no Client ID is filled in, and Save sends nothing',
    edits: [{ file: SCREEN, find: '          pickedHere.current === partnerId &&\n', replace: '' }],
  },
  {
    name: 'l63-the-client-id-box-hides-the-value-it-has',
    breaks: [UNIT],
    expect: '> the Client ID the invoice carries is shown even when the partner’s list does not hold it',
    edits: [
      {
        file: SCREEN,
        find: "known.length && d.clientId.trim() !== '' && !known.some((o) => o.value === d.clientId)",
        replace: "known.length && d.clientId.trim() === '?' && !known.some((o) => o.value === d.clientId)",
      },
    ],
  },
  {
    name: 'l63-the-saved-record-hides-its-expenses',
    breaks: [UNIT],
    expect: '> the saved record names its partner, its customer and its expenses, and opens to be edited',
    edits: [
      {
        file: SCREEN,
        find: "        ['cost', t('finance.new.sums.cost'), c.sums.approved === null ? '—' : fmt(c.sums.approved, locale)],\n",
        replace: '',
      },
    ],
  },
];
