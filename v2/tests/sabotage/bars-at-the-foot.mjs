// House rule 5's walk (31 Dec): on a phone the save bar of the invoice forms floated in the middle of the form.
const E2E = 'e2e:tests/e2e/bars-sit-at-the-foot-of-the-phone.alone.spec.ts';
export const sabotages = [
  {
    name: 'the-save-bar-floats-over-the-form-again',
    breaks: [E2E],
    expect: 'New invoice: the save bar sits at the foot of the page',
    edits: [
      {
        file: 'src/modules/finance/screens/NewInvoice.tsx',
        find: '@max-[639px]:bottom-[calc(0.75rem-var(--page-foot,0px))]',
        replace: '@max-[639px]:bottom-3',
      },
    ],
  },
  {
    name: 'a-field-reached-with-tab-stops-under-the-save-bar',
    breaks: [E2E],
    expect: 'no field reached with Tab is under the bar',
    edits: [
      {
        file: 'src/modules/finance/screens/NewInvoice.tsx',
        find: '@max-[639px]:[&_:is(input,button,a,textarea)]:scroll-mb-40',
        replace: '',
      },
    ],
  },
  {
    name: 'the-bar-under-selected-rows-floats-over-the-list-again',
    breaks: [E2E],
    expect: 'Tasks: the bar under selected rows sits at the foot of the page',
    edits: [
      {
        file: 'src/ui/BulkBar.tsx',
        find: 'sticky bottom-[calc(1rem-var(--page-foot,0px))]',
        replace: 'sticky bottom-4',
      },
    ],
  },
  {
    name: 'a-refusal-lies-on-the-save-bar',
    breaks: [E2E],
    expect: 'the refusal leaves the save bar free',
    edits: [{ file: 'src/ui/Toast.tsx', find: " || !!document.querySelector('[data-foot-bar]')", replace: '' }],
  },
];
