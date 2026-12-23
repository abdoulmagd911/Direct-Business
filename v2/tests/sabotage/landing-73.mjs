// Landing 73 (the November review, R42) · arrows and toasts follow the reading direction. The three were already
// fixed on the code and held by no test; each sabotage takes one of them back to what the review found, and the test
// named must go red for it.
const TABS = 'src/ui/Tabs.tsx';
const DATE_BOX = 'src/ui/DatePicker.tsx';
const TOAST = 'src/ui/Toast.tsx';
const TEST = 'unit:tests/unit/ui/landing-73-arrows-and-toasts-follow-the-reading-direction.test.tsx';

export const sabotages = [
  {
    name: 'l73-tab-arrows-do-not-flip-in-arabic',
    breaks: [TEST],
    expect: 'in Arabic the next tab is on the left',
    edits: [
      {
        file: TABS,
        find: "const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';",
        replace: 'const rtl = false;',
      },
    ],
  },
  {
    // flipped for everyone: English reads backwards
    name: 'l73-tab-arrows-are-flipped-in-english',
    breaks: [TEST],
    expect: 'English: right moves on',
    edits: [
      {
        file: TABS,
        find: "const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';",
        replace: 'const rtl = true;',
      },
    ],
  },
  {
    name: 'l73-date-box-arrows-do-not-flip-in-arabic',
    breaks: [TEST],
    expect: 'in Arabic the week runs right to left: left is the next day',
    edits: [
      {
        file: DATE_BOX,
        find: "const ltr = getComputedStyle(e.currentTarget).direction !== 'rtl';",
        replace: 'const ltr = true;',
      },
    ],
  },
  {
    name: 'l73-toasts-keep-the-right-corner-in-arabic',
    breaks: [TEST],
    expect: "the toasts' corner in Arabic",
    edits: [
      { file: TOAST, find: "position={rtl ? 'bottom-left' : 'bottom-right'}", replace: 'position="bottom-right"' },
    ],
  },
  {
    name: 'l73-toasts-read-left-to-right-in-arabic',
    breaks: [TEST],
    expect: 'and they read right to left',
    edits: [{ file: TOAST, find: "dir={rtl ? 'rtl' : 'ltr'}", replace: 'dir="ltr"' }],
  },
  {
    name: 'l73-choice-boxes-lie-left-to-right-in-arabic',
    breaks: [TEST],
    expect: 'ar: the choice box',
    edits: [{ file: 'src/ui/Select.tsx', find: ' disabled={disabled} dir={dir}>', replace: ' disabled={disabled}>' }],
  },
  {
    name: 'l73-menus-lie-left-to-right-in-arabic',
    breaks: [TEST],
    expect: 'ar: the open menu',
    edits: [{ file: 'src/ui/Menu.tsx', find: '<RM.Root dir={dir} {...props} />', replace: '<RM.Root {...props} />' }],
  },
];
