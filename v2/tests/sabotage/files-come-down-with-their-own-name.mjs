// A downloaded file keeps its name in any letters, and an upload that failed says why and is never listed twice.
const ROUTE = 'unit:tests/unit/files/the-download-route-checks-access-on-every-press.test.ts';
const UPLOAD = 'unit:tests/unit/files/a-file-upload-goes-through-command-with-a-toast-and-undo.test.tsx';
const SECTION = 'src/ui/record/FilesSection.tsx';

export const sabotages = [
  {
    name: 'a-download-name-is-encoded-twice',
    breaks: [ROUTE],
    expect: 'hands the storage the name once encoded, in any letters',
    edits: [
      {
        file: 'src/app/(app)/files/[id]/download/route.ts',
        find: "to.searchParams.set('download', info.download_name)",
        replace: "to.searchParams.set('download', encodeURIComponent(info.download_name))",
      },
    ],
  },
  {
    name: 'a-second-try-registers-the-file-again',
    breaks: [UPLOAD],
    expect: 'a second row was registered for the same file',
    edits: [
      { file: SECTION, find: 'const again = last.current.begun;', replace: 'const again = null as Begun | null;' },
    ],
  },
  {
    name: 'a-refused-file-is-offered-again',
    breaks: [UPLOAD],
    expect: 'a file that is not accepted says so, and is not offered again',
    edits: [
      { file: SECTION, find: "why instanceof DbError && why.kind !== 'Unavailable'", replace: 'false as boolean' },
    ],
  },
];
