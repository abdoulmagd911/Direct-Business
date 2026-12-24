// V837: an amount of an invoice file that cannot be read. Each sabotage takes back one promise.
const TEST = 'unit:tests/unit/imports/an-amount-that-cannot-be-read-holds-its-invoice.test.ts';
const file = 'src/modules/imports/normalise.ts';
export const sabotages = [
  {
    name: 'an-item-total-that-cannot-be-read-is-nothing',
    breaks: [TEST],
    expect: 'on an item holds the invoice and names the row and what it says',
    edits: [
      { file, find: "group.unread ??= unreadable('item_total', rowNo, written);", replace: 'group.unread ??= null;' },
    ],
  },
  {
    name: 'an-invoice-total-that-cannot-be-read-is-guessed',
    breaks: [TEST],
    expect: 'on the invoice is not replaced by the sum of its items',
    edits: [
      {
        file,
        find: "group.unread ??= unreadable('invoice_total', rowNo, written);",
        replace: 'group.unread ??= null;',
      },
    ],
  },
  {
    name: 'a-wallet-top-up-with-no-amount-is-revenue',
    breaks: [TEST],
    expect: 'on a wallet top-up holds the invoice, by its product or by its name',
    edits: [
      { file, find: "group.unread ??= { rowNo, why: { code: 'wallet_blank' } };", replace: 'group.unread ??= null;' },
    ],
  },
  {
    name: 'items-with-a-blank-stand-for-the-total',
    breaks: [TEST],
    expect: 'on an item and on its invoice leaves no amount to count',
    edits: [{ file, find: 'group.items.length > 0 && !group.blankItem', replace: 'group.items.length > 0' }],
  },
];
