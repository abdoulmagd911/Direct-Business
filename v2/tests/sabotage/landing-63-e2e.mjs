// Landing 63 in the browser: a negative price never reaches the database, the saved record names the partner picked
// and the expense kept with the invoice, and a saved invoice opens to be changed. Each sabotage takes one back; the
// spec must go red with its own words.
const FORM = 'src/modules/finance/invoice-form.ts';
const SCREEN = 'src/modules/finance/screens/NewInvoice.tsx';
const E2E = 'e2e:tests/e2e/landing-63-finance-entry-integrity.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l63-a-negative-price-is-sent',
    breaks: [E2E],
    expect: 'a negative price is refused in its box',
    edits: [
      {
        file: FORM,
        find: "  const below = (a: number | null | 'invalid') => typeof a === 'number' && a < 0 && !rules.negativeAmounts;",
        replace: "  const below = (a: number | null | 'invalid') => a === 'invalid' && rules.negativeAmounts;",
      },
    ],
  },
  {
    name: 'e2e-l63-the-picked-partner-is-not-sent',
    breaks: [E2E],
    expect: 'the saved record names the partner picked',
    edits: [
      // the pick is dropped, and so is the Client ID it filled in: the invoice is saved with words only
      {
        file: SCREEN,
        find: "      const id = await add('invoice', invoiceFields(d, lists));",
        replace: "      const id = await add('invoice', invoiceFields({ ...d, clientId: '' }, lists));",
      },
      { file: SCREEN, find: '      if (d.partner) await pick(id, d.partner.id);', replace: '      void pick;' },
    ],
  },
  {
    name: 'e2e-l63-the-saved-record-has-no-edit',
    breaks: [E2E],
    expect: 'data-last-saved-edit',
    edits: [{ file: SCREEN, find: '        {c?.mayEdit ? (', replace: "        {c?.mayEdit && c.ref === '' ? (" }],
  },
];
