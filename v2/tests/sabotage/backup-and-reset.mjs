// Sabotages for the backup and the go-live reset (V560 to V566): each breaks one promise, and its test must go red.
const backup = 'unit:tests/unit/ops/a-backup-is-sealed-and-kept-outside.test.ts';
const reset = 'unit:tests/unit/ops/the-reset-refuses-until-everything-is-right.test.ts';
const said = 'unit:tests/unit/ops/a-failure-names-what-failed-never-a-value.test.ts';

export const sabotages = [
  {
    name: 'backup-accepts-a-short-passphrase',
    breaks: [backup],
    expect: '> refuses a passphrase that is short or simple',
    edits: [{ file: 'scripts/ops/seal.mjs', find: 'p.length < 20 ||', replace: 'p.length < 4 ||' }],
  },
  {
    name: 'backup-of-the-live-app-into-a-folder',
    breaks: [backup],
    expect: '> is never kept in the repository, in Supabase, or for the live app in a folder',
    edits: [{ file: 'scripts/ops/store.mjs', find: 'if (isLive(env.BACKUP_DB_URL))', replace: 'if (false)' }],
  },
  {
    name: 'backup-keeps-no-month',
    breaks: [backup],
    expect: '> keeps the last thirty nights and the first of each of twelve months',
    edits: [
      {
        file: 'scripts/ops/store.mjs',
        find: '.slice(-monthly)) kept.add(s);',
        replace: '.slice(-monthly)) kept.has(s);',
      },
    ],
  },
  {
    name: 'restore-over-the-live-app',
    breaks: [backup],
    expect: '> is never restored over the live app, and elsewhere only into a project named for it',
    edits: [{ file: 'scripts/ops/restore.mjs', find: 'if (isLive(dbUrl) || isLive(apiUrl))', replace: 'if (false)' }],
  },
  {
    name: 'backup-half-its-keys-is-a-quiet-night',
    breaks: [backup],
    expect: '> is off without its keys, on with all of them, and an error with some',
    edits: [{ file: 'scripts/ops/keys.mjs', find: 'if (STORAGE.every(', replace: 'if (STORAGE.some(' }],
  },
  {
    name: 'reset-forgets-a-table',
    breaks: [reset],
    expect: '> has every table of the app in one list',
    edits: [{ file: 'scripts/ops/reset-scope.json', find: '"core.file", "core.file_link"', replace: '"core.file"' }],
  },
  {
    name: 'reset-on-live-by-the-command-alone',
    breaks: [reset],
    expect: "> takes only the owner's own typing on the live app, never the command's",
    edits: [
      { file: 'scripts/ops/reset.mjs', find: 'if (!ownerGo) return', replace: 'if (!ownerGo && !argument) return' },
    ],
  },
  {
    name: 'reset-on-a-backup-nobody-restored',
    breaks: [reset],
    expect: '> wants a backup that is fresh, restored once, and of the same content',
    edits: [{ file: 'scripts/ops/reset.mjs', find: 'if (!drill || drill.sha256 !== sealed)', replace: 'if (false)' }],
  },
  {
    name: 'a-failed-restore-prints-the-row',
    breaks: [said],
    expect: "> leaves the refused row out of a tool's error, and keeps the table and the rule",
    edits: [
      {
        file: 'scripts/ops/said.mjs',
        find: "return new Said(`${tool} ${words.join(', ')}`);",
        replace: "return new Said(`${tool} failed: ${said.trim().split('\\n').slice(-6).join(' ')}`);",
      },
    ],
  },
  {
    name: 'a-refused-reset-prints-the-value',
    breaks: [said],
    expect: "> leaves values out of the database's own error, and keeps its code, table, rule and the app's key",
    edits: [
      {
        file: 'scripts/ops/said.mjs',
        find: "String(o.message).includes('.') ? name(o.message) : '',",
        replace: 'String(o.message),',
      },
    ],
  },
];
