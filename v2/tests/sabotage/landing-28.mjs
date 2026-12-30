// Landing 28 (15 Nov): the broken-pages fix — the Discount Codes reads run with JIT off, a failed code detail says
// what failed, and the Activity page neither offers the settings log to a switched session nor falls when one of
// its reads fails. Each sabotage takes one of those back, and the test named must go red for it.
const MIGRATION = 'supabase/migrations/20261115100000_codes_reads_no_jit.sql';
const LANDING_35 = 'supabase/migrations/20261122090200_perf_finance_reads_one_pass.sql';
// Landing 100 writes the three codes reads again, the setting among each one's own lines
const LANDING_100 = 'supabase/migrations/20261225201000_finance_one_rule_for_a_codes_sales.sql';
const headOf = (signature) =>
  `CREATE OR REPLACE FUNCTION finance.${signature}
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''`;
const jitOf = (signature) => ({
  file: LANDING_100,
  find: `${headOf(signature)}\n SET jit TO 'off'`,
  replace: headOf(signature),
});
const ACTIVITY_PAGE = 'src/app/(app)/activity/page.tsx';
const CODES_PAGE = 'src/app/(app)/codes/page.tsx';
const SWITCHED = 'unit:tests/unit/pages/a-switched-session-is-not-offered-the-settings-log.test.tsx';
const CODES_ERROR = 'unit:tests/unit/pages/a-failed-codes-detail-says-what-failed.test.tsx';
const E2E = 'e2e:tests/e2e/landing-28-codes-detail-and-switched-activity.spec.ts';

export const sabotages = [
  // ---- JIT-05: each drops the setting for one function from the migration
  {
    name: 'codes-list-loses-jit-off',
    breaks: ['sql:JIT-05'],
    expect: 'finance.codes_list runs with JIT off',
    // Landing 35 redefines the three codes reads and repeats the setting in its own migration (CREATE OR REPLACE
    // drops it), so each sabotage takes the setting away there too
    edits: [
      { file: MIGRATION, find: 'alter function finance.codes_list() set jit = off;', replace: '' },
      { file: LANDING_35, find: 'alter function finance.codes_list() set jit = off;', replace: '' },
      jitOf('codes_list()'),
    ],
  },
  {
    name: 'codes-detail-loses-jit-off',
    breaks: ['sql:JIT-05'],
    expect: 'finance.codes_detail runs with JIT off',
    // Landing 32 redefines finance.codes_detail and repeats the setting in its own migration (CREATE OR REPLACE drops
    // it), so the setting is taken away in both places
    edits: [
      { file: MIGRATION, find: 'alter function finance.codes_detail(uuid) set jit = off;', replace: '' },
      {
        file: 'supabase/migrations/20261119110000_finance_unified_ledger_counted_merges_filters.sql',
        find: 'alter function finance.codes_detail(uuid) set jit = off;',
        replace: '',
      },
      { file: LANDING_35, find: 'alter function finance.codes_detail(uuid) set jit = off;', replace: '' },
      {
        file: 'supabase/migrations/20261225193000_partner_one_code_per_service.sql',
        find: 'alter function finance.codes_detail(uuid) set jit = off;',
        replace: '',
      },
      jitOf('codes_detail(p_code uuid)'),
    ],
  },
  {
    name: 'codes-by-company-loses-jit-off',
    breaks: ['sql:JIT-05'],
    expect: 'finance.codes_by_company runs with JIT off',
    edits: [
      { file: MIGRATION, find: 'alter function finance.codes_by_company() set jit = off;', replace: '' },
      { file: LANDING_35, find: 'alter function finance.codes_by_company() set jit = off;', replace: '' },
      jitOf('codes_by_company()'),
    ],
  },
  // ---- the switched session and the settings log
  {
    name: 'switched-session-asks-for-the-settings-log',
    breaks: [SWITCHED],
    expect: '> the settings address lands on the default tab, and the settings log is never asked for',
    edits: [
      {
        file: ACTIVITY_PAGE,
        find: "  if (me.test_switch && tab === 'settings') {",
        replace: "  if (me.test_switch && tab === 'never') {",
      },
    ],
  },
  {
    name: 'switched-session-is-drawn-the-settings-tab',
    breaks: [SWITCHED],
    expect: '> the tab row of a switched session has no Settings tab; the other three stay',
    edits: [
      {
        file: 'src/modules/settings/screens/ActivityScreen.tsx',
        find: "me.test_switch ? TABS.filter((k) => k !== 'settings') : TABS",
        replace: 'TABS',
      },
    ],
  },
  // ---- one failing read never takes the page down
  {
    name: 'activity-tab-read-is-not-caught',
    breaks: [SWITCHED],
    expect: '> a refused tab read leaves the tab row standing and says what failed',
    edits: [{ file: ACTIVITY_PAGE, find: '    readAgain(tabRead, keep),', replace: '    tabRead(),' }],
  },
  // ---- a failed code detail says what failed
  {
    name: 'codes-detail-drops-its-error',
    breaks: [CODES_ERROR],
    expect: '> a statement cancelled for time shows its kind and its code',
    edits: [{ file: CODES_PAGE, find: '            detailFailure.ref = failureRef(e);', replace: '' }],
  },
  // ---- the same two, in the browser
  {
    name: 'e2e-codes-detail-drops-its-error',
    breaks: [E2E],
    expect: 'the failed detail says what failed',
    edits: [{ file: CODES_PAGE, find: '            detailFailure.ref = failureRef(e);', replace: '' }],
  },
  {
    name: 'e2e-switched-session-is-offered-the-settings-log',
    breaks: [E2E],
    expect: 'the settings address lands on the default tab',
    edits: [
      {
        file: ACTIVITY_PAGE,
        find: "  if (me.test_switch && tab === 'settings') {",
        replace: "  if (me.test_switch && tab === 'never') {",
      },
    ],
  },
];
