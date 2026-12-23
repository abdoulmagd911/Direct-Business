// Row 48 (V589, V590): a client's own credit limit on its record, each rule broken in the code, and the test named goes
// red for it.
const TEST = 'unit:tests/unit/partners/row-48-a-clients-own-credit-limit.test.tsx';
const RULE = 'src/modules/partners/credit.ts';
const FIELD = 'src/modules/partners/screens/record/CreditLimitField.tsx';

export const sabotages = [
  {
    // a limit agreed for next month would be shown as today's
    name: 'r48-a-later-limit-counts-today',
    breaks: [TEST],
    expect: '> is the newest whose day has come, and starts on its own day',
    edits: [{ file: RULE, find: 'by.find((l) => l.effective_from <= day)', replace: 'by[0]' }],
  },
  {
    name: 'r48-zero-cannot-be-typed',
    breaks: [TEST],
    expect: '> 0 is a limit, Prepaid only',
    edits: [{ file: RULE, find: '? 0 : parseCreditLimit(text)', replace: '? null : parseCreditLimit(text)' }],
  },
  {
    name: 'r48-every-client-is-postpaid',
    breaks: [TEST],
    expect: '> a prepaid client with none shows no figure',
    edits: [{ file: RULE, find: " && i.subkind === 'postpaid'", replace: '' }],
  },
  {
    name: 'r48-the-button-is-offered-to-everyone',
    breaks: [TEST],
    expect: '> the button is only for one who may set it',
    edits: [{ file: FIELD, find: '{mayChange ? (\n            <Button', replace: '{true ? (\n            <Button' }],
  },
];
