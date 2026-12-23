// Landing 73 (the November review, R41 and R42) in the browser. Each sabotage takes one of the fixes the landing
// found already in place back to what the review described; the browser test named must go red for it.
// The spec: tests/e2e/landing-73-phone-and-right-to-left.alone.spec.ts.
const SPEC = 'e2e:tests/e2e/landing-73-phone-and-right-to-left.alone.spec.ts';
const TABS = 'src/ui/Tabs.tsx';
const DATE_BOX = 'src/ui/DatePicker.tsx';
const TOAST = 'src/ui/Toast.tsx';
const PROFILE = 'src/modules/org/screens/MyProfile.tsx';

export const sabotages = [
  {
    name: 'e2e-l73-date-box-arrows-do-not-flip-in-arabic',
    breaks: [SPEC],
    expect: 'in Arabic the left arrow is the next day',
    edits: [
      {
        file: DATE_BOX,
        find: "const ltr = getComputedStyle(e.currentTarget).direction !== 'rtl';",
        replace: 'const ltr = true;',
      },
    ],
  },
  {
    name: 'e2e-l73-tab-arrows-do-not-flip-in-arabic',
    breaks: [SPEC],
    expect: 'in Arabic the left arrow opens the next tab',
    edits: [
      {
        file: TABS,
        find: "const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';",
        replace: 'const rtl = false;',
      },
    ],
  },
  {
    name: 'e2e-l73-toasts-keep-the-right-corner-in-arabic',
    breaks: [SPEC],
    expect: "the toasts' corner in Arabic is the left",
    edits: [
      { file: TOAST, find: "position={rtl ? 'bottom-left' : 'bottom-right'}", replace: 'position="bottom-right"' },
    ],
  },
  {
    // the two dates come back as columns on a phone: the four columns do not fit 375 px
    name: 'e2e-l73-the-devices-table-keeps-four-columns-on-a-phone',
    breaks: [SPEC],
    expect: 'nothing ends off the screen',
    edits: [
      {
        file: PROFILE,
        find: "<td className=\"hidden py-2.5 pe-3 font-data whitespace-nowrap text-muted sm:table-cell\">\n                  {formatDate(new Date(d.last_seen_at), locale, { dateStyle: 'medium', timeStyle: 'short' })}",
        replace:
          "<td className=\"py-2.5 pe-3 font-data whitespace-nowrap text-muted\">\n                  {formatDate(new Date(d.last_seen_at), locale, { dateStyle: 'medium', timeStyle: 'short' })}",
      },
    ],
  },
  {
    name: 'e2e-l73-the-page-does-not-hand-its-direction-down',
    breaks: [SPEC],
    expect: 'a choice box reads right to left',
    edits: [
      {
        file: 'src/app/layout.tsx',
        find: '<DirectionProvider dir={dirOf(prefs)}>',
        replace: '<DirectionProvider dir="ltr">',
      },
    ],
  },
];
