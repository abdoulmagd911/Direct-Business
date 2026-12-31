#!/usr/bin/env node
// @ts-check
// Test-data enrichment (the approved list of 23 Nov 2026): made-up records on every page, for the TEST users, so the
// pages have something to show while the workspace is tested. Run by the holder of the Admin account — the one account
// on the test-user switch list (V656) — never as a TEST user, who has no sign-in of their own:
//
//   ENRICH_API_URL=…  ENRICH_PUBLISHABLE_KEY=…  ENRICH_EMAIL=…  ENRICH_PASSWORD=…  node scripts/fixtures/enrich-test-data.mjs
//       → says what it WOULD add, and the exact change to each Finance figure. Writes nothing.
//   … node scripts/fixtures/enrich-test-data.mjs --write    → adds what is missing, then checks the Finance figures.
//   … node scripts/fixtures/enrich-test-data.mjs --clean    → removes every record named "TEST · " on its pages,
//         whoever added it, and the script's own invoices and drafts. Where others add TEST records too, as in the live
//         workspace, use --pages --clean: it removes only the names listed here.
//   … node scripts/fixtures/enrich-test-data.mjs --pages [--write | --clean]
//       → Pipeline, Projects and Reports alone (V815): cards on every board, projects with a few steps, two drafts of
//         reports. It hangs them on the TEST organisations that are there, whoever added them, adds no organisation, no
//         invoice and no achievement, and its --clean removes only the names listed here.
//
// ENRICH_EMAIL and ENRICH_PASSWORD are the Admin account's. The rules it keeps:
//   · it signs in as the Admin account, reads who the TEST users are, then switches this one sign-in to the TEST Admin
//     with the app's own switch (api.test_switch_start), so every read and write is the TEST Admin's and every log row
//     names the owner behind it; it stops unless the app then answers as the TEST Admin;
//   · whatever happens — done, refused, or a fault — it switches back (api.test_switch_end), reads who it is again and
//     says so, then signs out; if the switch-back cannot be proven it says so loudly and ends with a failure;
//   · it writes only through the app's own doors (api.*), so every rule, log entry and notification is the real one —
//     no migration, no direct database write, no file import, no setting, role or access change;
//   · it creates no people: the TEST Admin, Head, Member and Viewer must exist (it stops and says which is missing);
//   · every record it makes is made up and its title or name starts with "TEST · "; it never changes a
//     record it did not make (what --clean removes is said above);
//   · a second --write adds only what is missing; --clean leaves a draft or a project in which somebody has begun their own work.
// Not in it: files. An upload goes to file storage, which the local stack this was proven on does not run — so the two
// test files of the approved list are added by hand in the browser, on the first TEST client.
// The password is read from the environment and never printed. Every value is made up (rule 7).
import { createClient } from '@supabase/supabase-js';

const MARK = 'TEST · ';
const REASON = 'TEST data: enrichment of 23 Nov';
/** Pipeline, Projects and Reports alone (V815). */
const pagesOnly = process.argv.includes('--pages');
const mode = process.argv.includes('--clean') ? 'clean' : process.argv.includes('--write') ? 'write' : 'plan';

/** A stop with a reason: caught by the runner at the end of this file, which switches back before it exits. */
class Stop extends Error {}
/** @returns {never} */
function fail(/** @type {string} */ why) {
  throw new Stop(why);
}
const need = (/** @type {string} */ name) => {
  const v = process.env[name];
  if (!v) {
    console.error(`enrich: ${name} is not set`);
    process.exit(1);
  }
  return v;
};
const URL_API = need('ENRICH_API_URL');
const KEY = need('ENRICH_PUBLISHABLE_KEY');

const client = createClient(URL_API, KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  db: { schema: 'api' },
});
const EMAIL = need('ENRICH_EMAIL');
const PASSWORD = need('ENRICH_PASSWORD');
/** The switch this run holds: who is behind it, and whether it is on. */
const state = { switched: false, holder: /** @type {any} */ (null) };

async function main() {
  const signed = await client.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
  if (signed.error) fail(`the sign-in was refused: ${signed.error.message}`);
  const done = await client.rpc('sign_in_complete', { p_provider: 'email', p_device_label: 'Test-data enrichment' });
  if (done.data !== 'ok') fail(`the sign-in did not complete: ${done.data ?? done.error?.message}`);

  let writes = 0;
  /** Calls api.<fn>; a refusal stops the run, naming the door. */
  async function api(/** @type {string} */ fn, /** @type {Record<string, unknown>} */ args = {}) {
    const r = await client.rpc(fn, args);
    if (r.error) fail(`api.${fn}: ${r.error.message} ${r.error.details ?? ''}`);
    return /** @type {any} */ (r.data);
  }
  /** A door that writes: counted, and only ever called in --write or --clean. */
  async function write(/** @type {string} */ fn, /** @type {Record<string, unknown>} */ args) {
    if (mode === 'plan') fail(`a write (api.${fn}) was reached without --write: this is a fault in the script`);
    writes++;
    return api(fn, args);
  }

  // ---------------------------------------------------------------- who
  // as the Admin account: who it is, and who the TEST users are (the people list needs the admin role, which a switched
  // sign-in does not have — V656 (2))
  const real = await api('me');
  const people = /** @type {any[]} */ (await api('people'));
  const holder = people.find((p) => p.id === real?.person?.id);
  if (!holder?.role?.is_admin) fail('the signed-in person is not an admin: sign in as the Admin account');
  if (holder.is_test)
    fail('the signed-in person is a TEST user: sign in as the Admin account, which switches to TEST Admin');
  const testOf = (/** @type {string} */ role) =>
    people
      .filter((p) => p.is_test && p.active && p.can_sign_in && p.role?.key === role)
      .sort((a, b) => String(a.full_name_en).localeCompare(String(b.full_name_en)))[0];
  const WHO = { admin: testOf('admin'), head: testOf('head'), member: testOf('member'), viewer: testOf('viewer') };
  for (const [k, p] of Object.entries(WHO))
    if (!p) fail(`no TEST ${k} was found (a person marked TEST with that role)`);
  // the switch: from here every read and write is the TEST Admin's, logged with the Admin account named behind it
  state.holder = holder;
  const sw = await client.rpc('test_switch_start', { p_person: WHO.admin.id });
  if (sw.error)
    fail(
      `the switch to ${WHO.admin.full_name_en} was refused: ${sw.error.message}${/not_allowed/.test(sw.error.message) ? ' (this account is not on the test-user switch list)' : ''}`,
    );
  state.switched = true;
  const me = await api('me');
  if (me?.person?.id !== WHO.admin.id) fail(`after the switch the app does not answer as ${WHO.admin.full_name_en}`);
  const self = WHO.admin;
  console.log(`enrich: signed in as ${holder.full_name_en}; switched to ${self.full_name_en}`);

  const riyadh = (/** @type {number} */ offset = 0) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(Date.now() + offset * 86_400_000));
  const today = riyadh();
  /** The 15th of the month `back` months before this one, as YYYY-MM-DD. */
  const midMonth = (/** @type {number} */ back) => {
    const [y, m] = today.split('-').map(Number);
    const d = new Date(Date.UTC(Number(y), Number(m) - 1 - back, 15));
    return d.toISOString().slice(0, 10);
  };
  const yearStart = `${today.slice(0, 4)}-01-01`;

  // ---------------------------------------------------------------- what is already there (under this script's names)
  const rowsOf = (/** @type {any} */ a) => (Array.isArray(a) ? a : (a?.rows ?? a?.items ?? []));
  const mine = (/** @type {any[]} */ rows, /** @type {string} */ field) =>
    rows.filter((r) => typeof r?.[field] === 'string' && r[field].startsWith(MARK));
  async function allOf(
    /** @type {string} */ fn,
    /** @type {Record<string, unknown>} */ args,
    /** @type {string} */ field,
  ) {
    /** @type {any[]} */
    const out = [];
    for (let offset = 0; offset < 2000; offset += 100) {
      const page = rowsOf(await api(fn, { ...args, p_limit: 100, p_offset: offset }));
      out.push(...page);
      if (page.length < 100) break;
    }
    return mine(out, field);
  }
  const lists = {
    priority: rowsOf(await api('list', { p_list: 'priority' })).map((/** @type {any} */ x) => x.key),
    sideType: rowsOf(await api('list', { p_list: 'side_type' })),
    status: rowsOf(await api('list', { p_list: 'task_status' })).filter((/** @type {any} */ x) => x.active !== false),
    source: rowsOf(await api('list', { p_list: 'pipeline_source' })).filter(
      (/** @type {any} */ x) => x.active !== false,
    ),
  };
  /** The workspace's own status for a locked meaning (the list's names may differ; its meanings do not). */
  const statusOf = (/** @type {string} */ meaning) =>
    lists.status.find((/** @type {any} */ x) => x.meaning === meaning)?.key ?? fail(`no task status means ${meaning}`);
  const prio = (/** @type {number} */ n) =>
    lists.priority.length ? lists.priority[n % lists.priority.length] : undefined;

  /** Everything on one board of the Pipeline: its stages in order, its cards, its reasons for losing one. */
  const screenOf = async (/** @type {string} */ board) => {
    const s = await api('pipeline_screen', { p_board: board });
    return { stages: s.board.stages, cards: s.cards, lost: s.lost_reasons };
  };
  /**
   * The drafts of reports this script made. A report has no name, so its lines tell: one of this script's is among its
   * Next targets or Notes. Never its challenges: the app copies an open one into the next report, which is somebody's own.
   * `kept` when somebody has typed a line or a figure of their own beside them: --clean leaves such a draft where it is.
   */
  async function exampleReports() {
    const out = [];
    const year = Number(today.slice(0, 4));
    const { years } = await api('reports', {});
    for (const y of [year - 1, year].filter((n) => years.includes(n)))
      for (const row of (await api('reports', { p_year: y })).rows) {
        if (row.status !== 'draft') continue;
        const whole = await api('report', { p_id: row.id });
        const lines = whole.sections.flatMap((/** @type {any} */ s) =>
          (s.data?.lines ?? []).map((/** @type {any} */ l) => ({ type: s.type, body: l.body })),
        );
        if (!lines.some((/** @type {any} */ l) => l.type !== 'challenges' && reportWords.has(l.body))) continue;
        const figures = whole.sections
          .filter((/** @type {any} */ s) => s.type === 'plan_indicators')
          .flatMap((/** @type {any} */ s) => s.data?.rows ?? []);
        // a KPI's target and result come from its own page; every other target, and a typed row's result, is typed here
        const typed = figures.some(
          (/** @type {any} */ f) =>
            !['kpi_count', 'kpi_value'].includes(f.source) &&
            (f.target !== null || (f.source === 'typed' && f.actual !== null)),
        );
        out.push({ ...whole, kept: typed || lines.some((/** @type {any} */ l) => !reportWords.has(l.body)) });
      }
    return out;
  }

  async function existing() {
    const listed = (/** @type {any[]} */ rows, /** @type {string} */ field, /** @type {string[]} */ names) =>
      pagesOnly ? rows.filter((r) => names.includes(r[field])) : rows;
    const partners = [
      ...(await allOf('partners', { p_filters: { side: 'client', q: 'TEST' } }, 'trade_name_en')),
      ...(await allOf('partners', { p_filters: { side: 'supplier_partner', q: 'TEST' } }, 'trade_name_en')),
      ...(await allOf(
        'partners',
        { p_filters: { side: 'client', q: 'TEST', include_archived: true } },
        'trade_name_en',
      )),
    ];
    const seen = new Set();
    return {
      partners: partners.filter((p) => !seen.has(p.id) && seen.add(p.id)),
      tasks: listed(
        await allOf('tasks', { p_filter: { q: 'TEST', scope: 'all', status: 'all' } }, 'title'),
        'title',
        STEPS.map((s) => s.title),
      ),
      projects: listed(
        await allOf('projects', { p_filter: { q: 'TEST' } }, 'name'),
        'name',
        PROJECTS.map((p) => p.name),
      ),
      achievements: pagesOnly ? [] : await allOf('achievements', { p_filter: { q: 'TEST' } }, 'title'),
      opportunities: listed(mine((await screenOf('partnership')).cards, 'title'), 'title', cardTitles),
      tenders: listed(mine((await screenOf('tender')).cards, 'title'), 'title', cardTitles),
      deals: listed(mine((await screenOf('corporate')).cards, 'title'), 'title', cardTitles),
      reports: await exampleReports(),
      // the search names an invoice by `invoice_id`; a row without one is not a typed invoice of this script
      invoices: rowsOf(pagesOnly ? [] : await api('finance_search', { p_text: 'TESTENR', p_limit: 50 }))
        .filter(
          (/** @type {any} */ r) => typeof r.ref === 'string' && r.ref.startsWith('TESTENR-') && r.source === 'manual',
        )
        .map((/** @type {any} */ r) => ({ ...r, id: r.invoice_id })),
    };
  }

  // ---------------------------------------------------------------- the list (approved 23 Nov)
  const ORGS = [
    {
      key: 'c1',
      name: 'TEST · Najd Travel Desk',
      ar: 'تجريبي · مكتب نجد للسفر',
      side: 'client',
      type: 'corporate',
      clientId: '990370001',
      sub: 'postpaid',
      status: 'active',
    },
    {
      key: 'c2',
      name: 'TEST · Hijaz Events Co',
      ar: 'تجريبي · شركة الحجاز للفعاليات',
      side: 'client',
      type: 'corporate',
      clientId: '990370002',
      sub: 'prepaid',
      status: 'active',
    },
    {
      key: 'c3',
      name: 'TEST · Eastern Prospect Group',
      ar: 'تجريبي · مجموعة الشرقية المحتملة',
      side: 'client',
      type: 'corporate',
      status: 'prospect',
    },
    {
      key: 'c4',
      name: 'TEST · Archived Old Client',
      ar: 'تجريبي · عميل قديم مؤرشف',
      side: 'client',
      type: 'corporate',
      status: 'active',
      archive: true,
    },
    {
      key: 's1',
      name: 'TEST · Gulf Hotels Supplier',
      ar: 'تجريبي · مورد فنادق الخليج',
      side: 'supplier_partner',
      type: null,
      status: 'active',
    },
    {
      key: 's2',
      name: 'TEST · Red Sea Transport Partner',
      ar: 'تجريبي · شريك نقل البحر الأحمر',
      side: 'supplier_partner',
      type: null,
      status: 'active',
    },
  ];
  /** Nine open tasks and two done ones for each of the three: due offsets in days from today. */
  const DUE = [-2, 0, 0, 2, 4, 6, 12, 20, 35];
  const TASK_WORDS = [
    'Call the travel desk',
    'Send the price list',
    'Confirm the booking sheet',
    'Prepare the visit notes',
    'Follow up on the contract',
    'Update the contact list',
    'Review the monthly figures',
    'Plan the next meeting',
    'Collect the missing papers',
  ];
  const TASKS = ['member', 'viewer', 'head'].flatMap((who) => [
    ...DUE.map((due, n) => ({ who, title: `${MARK}${who} ${n + 1} · ${TASK_WORDS[n]}`, due, n, done: false })),
    ...[0, 1].map((n) => ({
      who,
      title: `${MARK}${who} done ${n + 1} · Closed last week`,
      due: -7 - n,
      n: 9 + n,
      done: true,
    })),
  ]);
  /** The projects, with a few steps each: `status` is the kind of state it is in, whatever the workspace calls it. */
  const PROJECTS = [
    {
      name: `${MARK}Spring partner programme`,
      who: 'head',
      org: 'c1',
      start: -10,
      due: 40,
      status: 'active',
      health: 'on_track',
      line: 'on track',
      steps: [],
    },
    {
      name: `${MARK}Regional events season`,
      who: 'member',
      org: 'c2',
      start: -45,
      due: 12,
      status: 'active',
      health: 'at_risk',
      line: 'two venues are not confirmed yet',
      steps: ['Agree the list of venues', 'Confirm the transport plan'],
    },
    {
      name: `${MARK}Hotel rates refresh`,
      who: 'head',
      org: 's1',
      start: 14,
      due: 75,
      status: 'planned',
      health: null,
      line: '',
      steps: ['Ask for the new season rates'],
    },
    {
      name: `${MARK}Travel desk handbook`,
      who: 'member',
      org: 'c1',
      start: -90,
      due: -15,
      status: 'done',
      health: null,
      line: '',
      steps: ['Send the handbook for reading'],
    },
  ];
  const STEPS = PROJECTS.flatMap((p) =>
    p.steps.map((words, n) => ({
      title: `${MARK}Project step · ${words}`,
      project: p.name,
      who: p.who,
      due: Math.min(p.due, p.start + 20 + n * 7),
      done: p.status === 'done',
    })),
  );
  const ACHIEVEMENTS = [
    { who: 'member', title: `${MARK}Renewal agreed with the travel desk`, back: 0, org: 'c1' },
    { who: 'member', title: `${MARK}New route added to the offer`, back: 0 },
    { who: 'head', title: `${MARK}Quarterly review held`, back: 0 },
    { who: 'member', title: `${MARK}Late payment recovered`, back: 1, org: 'c2' },
    { who: 'head', title: `${MARK}Supplier terms improved`, back: 1 },
    { who: 'head', title: `${MARK}Team training completed`, back: 1 },
  ];
  /**
   * The Pipeline's cards. `at` is how far along the board: a number counts its open stages from the first one, 'won' and
   * 'lost' are what those stages mean — so a board whose stages were renamed in Settings is filled all the same. No card
   * is signed, handed over or onboarded: those write a contract or a status on the organisation as well.
   */
  const CARDS = [
    {
      board: 'corporate',
      title: `${MARK}Annual travel account`,
      org: 'c1',
      at: 0,
      value: 120000,
      due: 21,
      who: 'member',
    },
    {
      board: 'corporate',
      title: `${MARK}Staff training trips`,
      org: 'c2',
      at: 1,
      value: 45000,
      due: 10,
      who: 'member',
    },
    { board: 'corporate', title: `${MARK}Quarterly hotel block`, org: 'c1', at: 2, value: 86000, due: 5, who: 'head' },
    {
      board: 'corporate',
      title: `${MARK}Conference transport`,
      org: 'c3',
      at: 3,
      value: 64000,
      due: -2,
      who: 'member',
    },
    { board: 'corporate', title: `${MARK}Team retreat`, org: 'c2', at: 'won', value: 38000, due: -6, who: 'head' },
    {
      board: 'corporate',
      title: `${MARK}Seasonal flights`,
      org: 'c3',
      at: 'lost',
      value: 52000,
      due: -9,
      who: 'member',
    },
    {
      board: 'tender',
      title: `${MARK}Ministry travel services tender`,
      org: 'c3',
      at: 0,
      value: 400000,
      due: 30,
      who: 'head',
    },
    {
      board: 'tender',
      title: `${MARK}University travel tender`,
      org: 'c1',
      at: 1,
      value: 250000,
      due: 14,
      who: 'member',
    },
    {
      board: 'tender',
      title: `${MARK}Health forum transport tender`,
      org: 'c2',
      at: 2,
      value: 180000,
      due: -4,
      who: 'head',
    },
    {
      board: 'partnership',
      title: `${MARK}Corporate travel account`,
      org: 'c1',
      at: 0,
      value: 60000,
      due: 7,
      who: 'member',
    },
    { board: 'partnership', title: `${MARK}Events package`, org: 'c2', at: 1, value: 75000, due: 9, who: 'member' },
    {
      board: 'partnership',
      title: `${MARK}Shared booking offer`,
      org: 'c3',
      at: 'lost',
      value: 30000,
      due: -5,
      who: 'head',
    },
  ];
  const cardTitles = CARDS.map((c) => c.title);
  /** Two drafts, for the last month and the last quarter that ended. None is issued: an issued report stays for good. */
  const REPORTS = [{ months: 1 }, { months: 3 }];
  /**
   * The first day of the latest period of a kind that is over and has no report yet, within the last year.
   * @param {number} months @param {any} kind @param {any} board
   */
  function freePeriod(months, kind, board) {
    const [y, m] = today.split('-').map(Number);
    const own =
      kind.follows === 'appraisal' ? (board.starts?.[String(y)] ?? board.starts?.[String((y ?? 0) - 1)]) : null;
    const first = Number((own ?? '2000-01-01').slice(5, 7)) - 1;
    for (let back = months; back <= 12; back++) {
      const d = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1 - back, 1));
      const day = d.toISOString().slice(0, 10);
      const starts = (d.getUTCMonth() - first + 12) % months === 0;
      const taken = board.taken.some((/** @type {any} */ x) => x.kind_id === kind.id && x.from === day);
      if (starts && !taken) return day;
    }
    return null;
  }
  /** The lines typed in each of a report's typed sections; a section the workspace hides is passed over. */
  const REPORT_LINES = {
    challenges: [`${MARK}Two venues answered late`, `${MARK}The new price list waits for one supplier`],
    next_targets: [`${MARK}Close the hotel block`, `${MARK}Hold the partner meeting`],
    notes: [`${MARK}Example report: every line typed here is made up.`],
  };
  const reportWords = new Set(Object.values(REPORT_LINES).flat());
  /** Finance, option A: six typed invoices on the two TEST clients, across the last three months. */
  const INVOICES = [
    { ref: 'TESTENR-0001', org: 'c1', back: 2, status: 'Fully Paid', total: 4000 },
    { ref: 'TESTENR-0002', org: 'c1', back: 1, status: 'Fully Paid', total: 6000, cost: 2400 },
    { ref: 'TESTENR-0003', org: 'c2', back: 1, status: 'Fully Paid', total: 2500 },
    { ref: 'TESTENR-0004', org: 'c2', back: 0, status: 'Fully Paid', total: 3500 },
    { ref: 'TESTENR-0005', org: 'c1', back: 0, status: 'Pending', total: 5000 },
    { ref: 'TESTENR-0006', org: 'c2', back: 0, status: 'Draft', total: 1500 },
  ];
  /**
   * The exact change to the year-to-date Finance figures when all six are added, in riyals — measured on a database
   * built from zero (scripts/fixtures/enrich-prove-local.mjs) and checked again after every --write.
   */
  const FINANCE_CHANGE = { revenue: 16000, cost: 2400, profit: 3600 };

  /** The year-to-date figures as the Finance page reads them. */
  async function figures() {
    const p = await api('finance_period', { p_from: yearStart, p_to: today });
    const t = p?.totals ?? p?.total ?? p;
    const n = (/** @type {unknown} */ v) => (typeof v === 'number' ? v : v === null || v === undefined ? 0 : Number(v));
    return { revenue: n(t?.revenue), cost: n(t?.cost), profit: n(t?.profit) };
  }
  const money = (/** @type {number} */ v) => new Intl.NumberFormat('en-US').format(v);

  // ---------------------------------------------------------------- clean
  if (mode === 'clean') {
    const had = await existing();
    const before = await figures();
    const ids = (/** @type {any[]} */ a) =>
      a.map((x) => x.id ?? fail('a record to remove has no id: nothing more was removed'));
    if (had.invoices.length)
      await write('finance_rows_remove', { p_table: 'invoice', p_ids: ids(had.invoices), p_reason: REASON });
    if (had.achievements.length) await write('achievements_remove', { p_ids: ids(had.achievements), p_reason: REASON });
    if (had.opportunities.length)
      await write('pipeline_remove', { p_entity: 'opportunity', p_ids: ids(had.opportunities), p_reason: REASON });
    if (had.tenders.length)
      await write('pipeline_remove', { p_entity: 'tender', p_ids: ids(had.tenders), p_reason: REASON });
    if (had.deals.length) await write('pipeline_remove', { p_entity: 'deal', p_ids: ids(had.deals), p_reason: REASON });
    for (const x of had.reports.filter((d) => !d.kept))
      await write('report_remove', { p_id: x.id, p_version: x.version });
    if (had.tasks.length) await write('tasks_remove', { p_ids: ids(had.tasks), p_reason: REASON });
    // one by one: a project in which somebody has put a task of their own stays, and so does its organisation
    /** @type {any[]} */
    const keptProjects = [];
    for (const p of had.projects) {
      const args = { p_ids: ids([p]), p_reason: REASON };
      const r = await client.rpc('projects_remove', args);
      if (!r.error) writes++;
      else if (r.error.message === 'project.has_tasks') keptProjects.push(p);
      else fail(`api.projects_remove: ${r.error.message} ${r.error.details ?? ''}`);
    }
    const goes = pagesOnly ? [] : had.partners.filter((o) => !keptProjects.some((p) => p.partner_id === o.id));
    for (const p of goes) await write('partner_remove', { p_id: p.id, p_reason: REASON });
    const after = await figures();
    const kept = had.reports.filter((d) => d.kept).length;
    const left = await existing();
    console.log(
      `enrich --clean: removed ${had.tasks.length} tasks, ${had.projects.length - keptProjects.length} projects, ${goes.length} organisations, ${had.achievements.length} achievements, ${had.opportunities.length + had.tenders.length + had.deals.length} pipeline cards, ${had.reports.length - kept} reports, ${had.invoices.length} invoices.`,
    );
    if (kept) console.log(`  left where they are, somebody has typed in them since: ${kept} draft reports`);
    if (keptProjects.length)
      console.log(
        `  left where they are, somebody has a task of their own in them: ${keptProjects.map((p) => p.name).join(', ')}`,
      );
    const keptPartners = had.partners.length - goes.length;
    const remaining = Object.values(left).reduce((n, a) => n + a.length, 0) - kept - keptProjects.length - keptPartners;
    console.log(`  still there under this script's names: ${remaining}`);
    for (const k of /** @type {const} */ (['revenue', 'cost', 'profit']))
      console.log(
        `  Finance ${k}, year to date: ${money(before[k])} → ${money(after[k])} (${money(after[k] - before[k])})`,
      );
    if (remaining) fail('the clean-up left something behind: report this');
    return;
  }

  // ---------------------------------------------------------------- plan
  const had = await existing();
  const has = (/** @type {any[]} */ rows, /** @type {string} */ field, /** @type {string} */ value) =>
    rows.find((r) => r[field] === value);
  const allCards = [...had.deals, ...had.tenders, ...had.opportunities];
  const todo = {
    orgs: pagesOnly ? [] : ORGS.filter((o) => !has(had.partners, 'trade_name_en', o.name)),
    tasks: pagesOnly ? [] : TASKS.filter((t) => !has(had.tasks, 'title', t.title)),
    steps: STEPS.filter((s) => !has(had.tasks, 'title', s.title)),
    projects: PROJECTS.filter((p) => !has(had.projects, 'name', p.name)),
    achievements: pagesOnly ? [] : ACHIEVEMENTS.filter((a) => !has(had.achievements, 'title', a.title)),
    cards: CARDS.filter((c) => !has(allCards, 'title', c.title)),
    reports: REPORTS.filter((x) => !had.reports.some((h) => h.kind.months === x.months)),
    invoices: pagesOnly ? [] : INVOICES.filter((i) => !has(had.invoices, 'ref', i.ref)),
  };
  const clients = had.partners.filter(
    (p) => !p.archived_at && p.sides?.some((/** @type {any} */ s) => s.side === 'client'),
  );
  if (pagesOnly && todo.cards.length + todo.projects.length && !clients.length)
    fail('no TEST client was found to hang the cards and projects on: run without --pages first');
  const before = await figures();
  const partial = !pagesOnly && todo.invoices.length !== 0 && todo.invoices.length !== INVOICES.length;
  const change =
    !pagesOnly && todo.invoices.length === INVOICES.length ? FINANCE_CHANGE : { revenue: 0, cost: 0, profit: 0 };
  console.log(
    `enrich (${mode}) as ${self.full_name_en}; for ${WHO.head.full_name_en}, ${WHO.member.full_name_en}, ${WHO.viewer.full_name_en}`,
  );
  console.log(
    `  to add: ${todo.orgs.length} organisations (of ${ORGS.length}), ${todo.tasks.length} tasks (of ${TASKS.length}), ${todo.projects.length} projects (of ${PROJECTS.length}) with ${todo.steps.length} steps (of ${STEPS.length}), ${todo.achievements.length} achievements (of ${ACHIEVEMENTS.length}), ${todo.cards.length} pipeline cards (of ${CARDS.length}), ${todo.reports.length} reports (of ${REPORTS.length}), ${todo.invoices.length} invoices (of ${INVOICES.length})${pagesOnly ? ' — Pipeline, Projects and Reports alone' : '; with them a discount code, contacts, notes, steps and comments'}`,
  );
  if (partial)
    fail('some of the six test invoices are there and some are not: run --clean first, so the Finance change is exact');
  console.log('  Finance, year to date — the exact change this run makes:');
  for (const k of /** @type {const} */ (['revenue', 'cost', 'profit']))
    console.log(
      `    ${k.padEnd(8)} ${money(before[k]).padStart(12)} → ${money(before[k] + change[k]).padStart(12)}   (+${money(change[k])})`,
    );
  if (!pagesOnly)
    console.log(
      '    (revenue: the 4 fully paid invoices, 4,000 + 6,000 + 2,500 + 3,500; cost: the one approved cost, 2,400; profit: only the invoice whose cost is known, 6,000 − 2,400; the Pending 5,000 and the Draft 1,500 count in no figure)',
    );
  if (mode === 'plan') {
    console.log('  Nothing was written. Run again with --write to add it.');
    return;
  }

  // ---------------------------------------------------------------- write
  /** @type {Record<string, string>} */
  const org = Object.fromEntries(
    had.partners.map((p) => [ORGS.find((o) => o.name === p.trade_name_en)?.key ?? p.id, p.id]),
  );
  // --pages: a name of this list that is not there gives way to the TEST organisations that are, in turn
  if (pagesOnly) for (const [n, o] of ORGS.entries()) org[o.key] ??= clients[n % clients.length]?.id;
  for (const o of todo.orgs) {
    // the type comes from the workspace's own list: the one named, else the first of that side
    const types = lists.sideType.filter((/** @type {any} */ x) => x.side === o.side && x.active !== false);
    const type = (types.find((/** @type {any} */ x) => x.key === o.type) ?? types[0])?.key;
    if (!type) fail(`no organisation type is set up for the ${o.side} side`);
    const side = { side: o.side, type };
    const made = await write('partner_create', {
      p_partner: { trade_name_en: o.name, trade_name_ar: o.ar, sides: [side] },
      p_reason: REASON,
    });
    org[o.key] = made.id;
    await write('partner_owner_set', {
      p_id: made.id,
      p_side: o.side,
      p_person: WHO.member.id,
      p_from: null,
      p_reason: REASON,
    });
    await write('contact_save', {
      p_partner: made.id,
      p_id: null,
      p_values: {
        name_en: `TEST Contact ${o.key.toUpperCase()}`,
        email: `desk.${o.key}@example.test`,
        is_primary: true,
      },
    });
    if (o.clientId)
      await write('identifier_add', {
        p_partner: made.id,
        p_kind: 'payments_client_id',
        p_value: o.clientId,
        p_reason: REASON,
        p_subkind: o.sub,
      });
    if (o.status !== 'active') await write('partner_status_set', { p_id: made.id, p_side: o.side, p_status: o.status });
    await write('activity_log', {
      p_partner: made.id,
      p_type: 'call',
      p_outcome: 'answered',
      p_happened_on: riyadh(-3),
      p_body: 'TEST: a made-up call about next season.',
      p_next_step: null,
      p_next_step_on: null,
      p_mentions: null,
    });
    await write('note_add', {
      p_entity: 'partner',
      p_id: made.id,
      p_kind: 'comment',
      p_body: 'TEST: a made-up note on this organisation.',
      p_happened_on: null,
      p_mentions: null,
    });
    if (o.key === 'c1')
      await write('identifier_add', {
        p_partner: made.id,
        p_kind: 'discount_code',
        p_value: 'TESTENR10',
        p_reason: REASON,
      });
  }

  /** @type {Record<string, string>} */
  const projectId = Object.fromEntries(had.projects.map((p) => [p.name, p.id]));
  const projectStates = rowsOf(await api('list', { p_list: 'project_status' }));
  for (const p of todo.projects) {
    const status = projectStates.find((/** @type {any} */ x) => x.category === p.status && x.active !== false)?.key;
    const made = await write('project_save', {
      p_id: null,
      p_values: {
        name: p.name,
        owner_id: WHO[/** @type {'member'|'head'} */ (p.who)].id,
        partner_id: org[p.org],
        start_on: riyadh(p.start),
        due_on: riyadh(p.due),
        ...(status ? { status } : {}),
      },
    });
    projectId[p.name] = made.id;
    if (p.health)
      await write('project_health_set', {
        p_project: made.id,
        p_health: p.health,
        p_line: `TEST: a made-up health note — ${p.line}.`,
      });
  }
  for (const s of todo.steps) {
    const made = await write('task_create', {
      p_values: {
        title: s.title,
        owner_id: WHO[/** @type {'member'|'head'} */ (s.who)].id,
        due_on: riyadh(s.due),
        project_id: projectId[s.project],
      },
    });
    if (s.done) await write('task_status_set', { p_id: made.id, p_status: statusOf('done') });
  }

  /** @type {Record<string, string>} */
  const taskId = Object.fromEntries(had.tasks.map((t) => [t.title, t.id]));
  for (const t of todo.tasks) {
    const owner = WHO[/** @type {'member'|'viewer'|'head'} */ (t.who)];
    /** @type {Record<string, unknown>} */
    const values = { title: t.title, owner_id: owner.id, due_on: riyadh(t.due) };
    const p = prio(t.n);
    if (p) values.priority = p;
    if (t.n === 3) values.partner_id = org.c1;
    if (t.who === 'head' && t.n >= 5 && t.n <= 8) values.project_id = projectId[PROJECTS[0]?.name ?? ''];
    const made = await write('task_create', { p_values: values });
    taskId[t.title] = made.id;
    if (t.done) await write('task_status_set', { p_id: made.id, p_status: statusOf('done') });
    else if (t.n === 4 || t.n === 5)
      await write('task_status_set', { p_id: made.id, p_status: statusOf('in_progress') });
    // blocked is "in progress, with the reason it is stuck"
    else if (t.n === 7)
      await write('task_status_set', {
        p_id: made.id,
        p_status: statusOf('in_progress'),
        p_reason: 'TEST: waiting on a made-up approval',
      });
    if (!t.done && (t.n === 1 || t.n === 6)) {
      const first = await write('action_item_add', {
        p_task: made.id,
        p_values: { text: 'TEST step: gather the details' },
      });
      await write('action_item_add', { p_task: made.id, p_values: { text: 'TEST step: send it for review' } });
      await write('action_item_done', { p_id: first.id, p_done: true });
      await write('comment_add', {
        p_entity: 'task',
        p_id: made.id,
        p_body: 'TEST comment: waiting on the made-up reply.',
      });
      const decision = await write('comment_add', {
        p_entity: 'task',
        p_id: made.id,
        p_body: 'TEST decision: go ahead with the made-up plan.',
      });
      await write('comment_decide', { p_id: decision.id, p_on: true });
    }
  }

  for (const a of todo.achievements) {
    const cats = rowsOf(await api('achievement_categories', {})).filter(
      (/** @type {any} */ c) =>
        c.active !== false && !c.has_deal_value && !c.required_ref_system_id && !c.sets_prospect,
    );
    if (!cats.length) fail('no achievement category without a deal value was found: open this year’s plan first');
    /** @type {Record<string, unknown>} */
    const values = { category: cats[0].code, title: a.title, happened_on: a.back === 0 ? today : midMonth(a.back) };
    if (a.org) values.partner_id = org[a.org];
    // the second one is logged from the member's first done task
    if (a === ACHIEVEMENTS[1] && taskId[`${MARK}member done 1 · Closed last week`])
      values.source_task_id = taskId[`${MARK}member done 1 · Closed last week`];
    const made = await write('achievement_log', { p_values: values });
    await write('achievements_assign', {
      p_ids: [made.id],
      p_owner: WHO[/** @type {'member'|'head'} */ (a.who)].id,
      p_reason: REASON,
    });
  }

  if (todo.cards.length && !lists.source.length) fail('no pipeline source is set up');
  const clientTypes = lists.sideType.filter((/** @type {any} */ x) => x.side === 'client' && x.active !== false);
  const clientType = (clientTypes.find((/** @type {any} */ x) => x.key === 'corporate') ?? clientTypes[0])?.key;
  for (const board of [...new Set(todo.cards.map((c) => c.board))]) {
    const { stages, lost } = await screenOf(board);
    // the stages a card walks through before anything is decided, in the board's own order
    const open = stages.filter(
      (/** @type {any} */ s) => ['open', 'identified', 'preparing', 'submitted'].includes(s.meaning) && !s.optional,
    );
    for (const [n, c] of todo.cards.filter((x) => x.board === board).entries()) {
      const stage =
        typeof c.at === 'number'
          ? open[Math.min(c.at, open.length - 1)]
          : stages.find((/** @type {any} */ s) => s.meaning === c.at);
      const made = await write('pipeline_card_save', {
        p_board: board,
        p_id: null,
        p_values: {
          title: c.title,
          partner_id: org[c.org],
          owner_id: WHO[/** @type {'member'|'head'} */ (c.who)].id,
          source: lists.source[n % lists.source.length]?.key,
          value: c.value,
          due: riyadh(c.due),
          next_step: 'TEST: a made-up next step',
          ...(board === 'partnership' ? { side: 'client', type: clientType } : {}),
          ...(board === 'tender' ? { segment_reason: 'TEST: a made-up tender, no project yet' } : {}),
        },
      });
      if (stage && stage.key !== open[0]?.key)
        await write('pipeline_move', {
          p_entity: board === 'corporate' ? 'deal' : board === 'tender' ? 'tender' : 'opportunity',
          p_id: made.id,
          p_stage: stage.key,
          ...(c.at === 'lost' ? { p_values: { lost_reason: lost[0]?.key, note: 'TEST: a made-up reason' } } : {}),
        });
    }
  }

  if (todo.reports.length) {
    const board = await api('reports', {});
    for (const x of todo.reports) {
      const kind = board.kinds.find((/** @type {any} */ k) => k.months === x.months && k.shown);
      if (!kind) {
        console.log(`  no report of ${x.months} month(s) is set up: none was added`);
        continue;
      }
      const start = freePeriod(x.months, kind, board);
      if (!start) {
        console.log(`  every recent period of ${x.months} month(s) has a report already: none was added`);
        continue;
      }
      const person = board.people.includes(WHO.head.id) ? WHO.head.id : self.id;
      const made = await write('report_add', { p_kind: kind.id, p_start: start, p_person: person });
      let whole = await api('report', { p_id: made.id });
      for (const [type, lines] of Object.entries(REPORT_LINES)) {
        const section = whole.sections.find((/** @type {any} */ s) => s.type === type);
        if (!section) continue;
        await write('report_lines_save', {
          p_id: whole.id,
          p_version: whole.version,
          p_section: section.id,
          p_lines: lines.map((body) => ({
            id: null,
            body,
            person_id: type === 'notes' ? null : person,
            on: type === 'next_targets' ? riyadh(20) : null,
            // solved: the app copies an open challenge into the next report, which would be somebody's own
            open: type !== 'challenges',
          })),
        });
        whole = await api('report', { p_id: made.id });
      }
      if (!whole.sections.some((/** @type {any} */ s) => s.type !== 'challenges' && s.type in REPORT_LINES)) {
        // nothing typed in it could tell the next run that the draft is this script's
        await write('report_remove', { p_id: whole.id, p_version: whole.version });
        console.log(`  the report of ${x.months} month(s) shows neither Next targets nor Notes: none was added`);
      }
    }
  }

  for (const i of todo.invoices) {
    const o = ORGS.find((x) => x.key === i.org);
    const on = i.back === 0 ? riyadh(-1) : midMonth(i.back);
    const made = await write('finance_row_add', {
      p_table: 'invoice',
      p_fields: {
        ref: i.ref,
        kind: 'transaction',
        status: i.status,
        created_on: on,
        ...(i.status === 'Fully Paid' ? { paid_on: on } : {}),
        total_sar: i.total,
        client_id: o?.clientId,
        customer_name: o?.name,
      },
      p_reason: REASON,
    });
    if (i.cost)
      await write('finance_row_add', {
        p_table: 'expense_line',
        p_fields: { invoice_id: made.id, expense_type: 'Hotel', status: 'Approved', amount_sar: i.cost },
        p_reason: REASON,
      });
  }
  if (!pagesOnly && !has(had.partners, 'trade_name_en', ORGS[3]?.name ?? '') && org.c4)
    await write('partner_archive', { p_id: org.c4, p_reason: REASON });

  const after = await figures();
  console.log(`enrich --write: done, ${writes} writes through the app's doors.`);
  let exact = true;
  for (const k of /** @type {const} */ (['revenue', 'cost', 'profit'])) {
    const moved = after[k] - before[k];
    if (moved !== change[k]) exact = false;
    console.log(
      `  Finance ${k}, year to date: ${money(before[k])} → ${money(after[k])} (+${money(moved)}; expected +${money(change[k])})`,
    );
  }
  if (!exact) fail('the Finance figures did not move by exactly what was said: run --clean and report this');
}

// ---------------------------------------------------------------- the runner: whatever happened, switch back
/** Ends the switch and proves it: the app must answer as the Admin account again. */
async function switchBack() {
  const name = state.holder?.full_name_en ?? 'the Admin account';
  const ended = await client.rpc('test_switch_end');
  if (ended.error) {
    console.error(
      `enrich: THE SWITCH BACK WAS REFUSED (${ended.error.message}). Sign this account out of every device (My profile) to end it.`,
    );
    return false;
  }
  const again = await client.rpc('me');
  const back = !again.error && again.data?.person?.id === state.holder?.id;
  console.log(`enrich: switched back to ${name}: ${back ? 'yes' : 'NO'}`);
  if (!back)
    console.error(`enrich: THE SWITCH BACK COULD NOT BE PROVEN. Sign this account out of every device (My profile).`);
  else state.switched = false;
  return back;
}

let code = 0;
try {
  await main();
} catch (e) {
  code = 1;
  console.error(`enrich: ${e instanceof Stop ? e.message : e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
}
if (state.switched && !(await switchBack())) code = 1;
await client.auth.signOut({ scope: 'local' });
process.exit(code);
