// Landing 99 (V847 to V849) — a module that is off is closed at every address and gone from every page.
const UNIT = 'unit:tests/unit/shell/a-module-that-is-off-says-so-at-every-address.test.tsx';
const E2E = 'e2e:tests/e2e/landing-99-modules.alone.spec.ts';
const SWITCHES = 'src/core/registry/switches.ts';

export const sabotages = [
  {
    name: 'l99-an-off-address-is-read-by-its-first-word-only',
    breaks: [UNIT],
    expect: 'goes with',
    edits: [
      {
        file: SWITCHES,
        find: 'if (!best || route.length > best.route.length)',
        replace: 'if (!best || route.length < best.route.length)',
      },
    ],
  },
  {
    name: 'l99-an-off-page-is-drawn-anyway',
    breaks: [E2E],
    expect: 'the address says so',
    edits: [
      {
        file: 'src/ui/shell/SwitchedOff.tsx',
        find: 'if (!me || !off) return',
        replace: 'if (!me || !off || off.label) return',
      },
    ],
  },
  {
    name: 'l99-my-day-keeps-the-tasks-of-an-off-module',
    breaks: [E2E],
    expect: 'no tasks on My day',
    edits: [
      {
        file: 'src/modules/my-day/screens/MyDay.tsx',
        find: "{scope === 'me' && tasksOn ? <TodaysThree",
        replace: "{scope === 'me' ? <TodaysThree",
      },
    ],
  },
];
