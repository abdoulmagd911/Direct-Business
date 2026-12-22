// Landing 64 (the review of 2 Dec, findings B7, B12, B16, F-03 and F-16) · the screen's part of "records that show or
// keep the wrong thing": the Responsible picked in Quick add is the one sent, a typed partner is not a choice, the
// partner box says Partner, a note that is not there offers Recently deleted, and Recently deleted reads its list
// again after a restore and after its Undo. Each sabotage takes one of those back; the test named must go red for
// it. The database's part (B14, B15, B16): DEL-06, DEL-07, ASK-04 and their own sabotages under supabase/tests/sabotage.
const RULES = 'src/modules/tasks/rules.ts';
const PICKER = 'src/modules/my-day/screens/PartnerPicker.tsx';
const NOTE_PAGE = 'src/app/(app)/my-day/notes/[id]/page.tsx';
const DELETED = 'src/modules/settings/screens/RecentlyDeleted.tsx';
const TEST = 'unit:tests/unit/tasks/landing-64-records-show-and-keep-the-right-thing.test.tsx';

export const sabotages = [
  // ---- B7
  {
    name: 'l64-my-own-pick-is-left-to-the-default',
    breaks: [TEST],
    expect: '> picking myself on a partner’s task sends me, not nobody',
    edits: [
      {
        file: RULES,
        find: 'if (input.ownerId) values.owner_id',
        replace: 'if (input.ownerId && input.ownerId !== me) values.owner_id',
      },
    ],
  },
  // ---- F-16
  {
    name: 'l64-a-typed-partner-passes-as-valid',
    breaks: [TEST],
    expect: '> a form holding the box is not sent while a typed name is unpicked',
    edits: [
      {
        file: PICKER,
        find: "box.current?.setCustomValidity(unpicked ? t('pages.myDay.turn.pickFromList') : '');",
        replace: "box.current?.setCustomValidity('');",
      },
    ],
  },
  {
    name: 'l64-the-form-is-never-told',
    breaks: [TEST],
    expect: '> typed and not picked: the box is not valid, the form is told',
    edits: [{ file: PICKER, find: '    tell.current?.(unpicked);\n', replace: '' }],
  },
  {
    name: 'l64-the-unpicked-line-never-shows',
    breaks: [TEST],
    expect: '> typed and not picked: the box is not valid, the form is told',
    edits: [{ file: PICKER, find: '        onBlur={() => setLeft(true)}\n', replace: '' }],
  },
  // ---- the owner's word: Partner
  {
    name: 'l64-the-box-says-organisations',
    breaks: [TEST],
    expect: '> the box and its empty answer say Partner, in English and in Arabic',
    edits: [
      {
        file: 'messages/en.json',
        find: '"searchOrg": "Search partners by name or number"',
        replace: '"searchOrg": "Search organisations by name or number"',
      },
    ],
  },
  // ---- B16
  {
    name: 'l64-a-missing-note-has-no-way-to-recently-deleted',
    breaks: [TEST],
    expect: '> the not-there page links to Recently deleted in one press',
    edits: [{ file: NOTE_PAGE, find: 'href="/recently-deleted"', replace: 'href="/my-day"' }],
  },
  // ---- F-03
  {
    name: 'l64-an-undone-restore-leaves-the-list-as-it-was',
    breaks: [TEST],
    expect: '> both steps ask the page to read again',
    edits: [
      {
        file: DELETED,
        find: '{ after: () => router.refresh(), afterUndo: () => router.refresh() },',
        replace: '{ after: () => router.refresh() },',
      },
    ],
  },
];
