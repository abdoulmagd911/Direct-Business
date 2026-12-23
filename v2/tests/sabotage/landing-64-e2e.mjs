// Landing 64 (the review of 2 Dec) — records that show or keep the wrong thing, in the browser
// (tests/e2e/landing-64-records-right.spec.ts). The database's own sabotages are under supabase/tests/sabotage.
const PICKER = 'src/modules/my-day/screens/PartnerPicker.tsx';
const NOTE_PAGE = 'src/app/(app)/my-day/notes/[id]/page.tsx';
const E2E = 'e2e:tests/e2e/landing-64-records-right.spec.ts';

export const sabotages = [
  {
    name: 'e2e-l64-a-missing-note-has-no-way-to-recently-deleted',
    breaks: [E2E],
    expect: 'a note that is not there offers Recently deleted',
    edits: [{ file: NOTE_PAGE, find: '              data-note-recently-deleted\n', replace: '' }],
  },
  {
    name: 'e2e-l64-a-typed-partner-says-nothing',
    breaks: [E2E],
    expect: 'a typed partner that was not picked says so',
    edits: [{ file: PICKER, find: '      {unpicked && left ? (', replace: '      {unpicked && left && !q ? (' }],
  },
];
