#!/usr/bin/env node
// @ts-check
// The proof of scripts/fixtures/enrich-test-data.mjs on THIS machine only. On the local Supabase stack it makes the
// workspace's shape: a made-up Admin account (an admin, NOT marked TEST, with a made-up @example.test sign-in) on the
// test-user switch list, and four TEST people (an admin, a head, a member and a viewer, marked TEST) with no sign-in of
// their own, as in the live workspace (V656). It opens this year's achievement plan, then runs the enrichment as a
// person would against the live workspace, signed in as the Admin account:
//   plan → write → write again (must add nothing) → clean → a run that is refused part-way →
//   the same round with --pages (Pipeline, Projects and Reports alone, V815) → plan
// printing the Finance figures at each step. It fails unless they return exactly to where they started, unless every
// run says it switched back, and unless no sign-in is left switched after any run — the refused one included.
//
//   node scripts/fixtures/enrich-prove-local.mjs      (from v2/, after: supabase start, supabase db reset --local)
//
// It refuses any address that is not on this machine (scripts/fixtures/guard.mjs). Every value is made up (rule 7).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { fates } from '../ops/reset.mjs';
import { FIXTURE_DOMAIN, notLocal } from './guard.mjs';

const V2 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PASSWORD = 'Fixture-Pass-2026';
function fail(/** @type {string} */ why) {
  console.error(`enrich proof: ${why}`);
  process.exit(1);
}
const out = spawnSync('node', ['scripts/e2e/stack-env.mjs'], { cwd: V2, encoding: 'utf8' });
if (out.status !== 0) fail(out.stderr.trim() || 'the local stack did not answer (supabase start)');
/** @type {Record<string, string>} */
const env = {};
for (const line of out.stdout.split('\n')) {
  const i = line.indexOf('=');
  if (i > 0) env[line.slice(0, i)] = line.slice(i + 1);
}
const refusal = notLocal({ 'the API': env.NEXT_PUBLIC_SUPABASE_URL, 'the database': env.V2_DB_URL });
if (refusal) fail(refusal);

const db = new pg.Client({ connectionString: env.V2_DB_URL });
await db.connect();
const sql = async (/** @type {string} */ text, /** @type {unknown[]} */ params = []) =>
  (await db.query(text, params)).rows;
const email = (/** @type {string} */ key) => `enrich.test.${key}@${FIXTURE_DOMAIN}`;

if (!(await sql(`select 1 from core.person_email where email = $1`, [email('holder')])).length) {
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL ?? '', env.SUPABASE_SECRET_KEY ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.admin;
  await sql(`insert into core.department (code, name_en, name_ar) values ('commercial', 'Commercial', 'التجاري')
             on conflict (code) do nothing`);
  const [dep] = await sql(`select id from core.department where code = 'commercial'`);
  const [team] = await sql(
    `insert into core.team (department_id, code, name_en, name_ar) values ($1, 'enrich_test_desk', 'TEST desk', 'مكتب تجريبي')
     returning id`,
    [dep.id],
  );
  // the made-up Admin account: an admin, not TEST, with a sign-in, on the switch list
  const [holder] = await sql(
    `insert into core.person (full_name_en, full_name_ar, department_id, team_id, role_id, can_sign_in, kind, is_test)
     values ('Made-up Admin Account', 'حساب مسؤول وهمي', $1, $2, (select id from core.role where key = 'admin'), true,
             'staff', false) returning id`,
    [dep.id, team.id],
  );
  await sql(`insert into core.person_email (person_id, email, is_primary) values ($1, $2, true)`, [
    holder.id,
    email('holder'),
  ]);
  const made = await admin.createUser({ email: email('holder'), password: PASSWORD, email_confirm: true });
  if (!made.data.user) fail(`could not make the sign-in for ${email('holder')}: ${made.error?.message}`);
  await sql(
    `insert into core.person_auth (auth_user_id, person_id, email, password_set_at) values ($1, $2, $3, now())`,
    [made.data.user?.id, holder.id, email('holder')],
  );
  await sql(`insert into core.test_switch_holder (person_id, note) values ($1, 'made up: the enrichment proof')`, [
    holder.id,
  ]);
  // the TEST people: marked TEST, no e-mail and no sign-in, as in the live workspace
  for (const [key, en, ar] of /** @type {[string, string, string][]} */ ([
    ['admin', 'TEST Admin', 'مسؤول تجريبي'],
    ['head', 'TEST Head', 'رئيس تجريبي'],
    ['member', 'TEST Member', 'عضو تجريبي'],
    ['viewer', 'TEST Viewer', 'مشاهد تجريبي'],
  ])) {
    await sql(
      `insert into core.person (full_name_en, full_name_ar, department_id, team_id, role_id, can_sign_in, kind, is_test)
       values ($1, $2, $3, $4, (select id from core.role where key = $5), true, 'staff', true)`,
      [en, ar, dep.id, team.id, key],
    );
  }
  await sql(
    `update core.team set lead_person_id = (select id from core.person where full_name_en = 'TEST Head' and is_test)
     where id = $1`,
    [team.id],
  );
  await sql(
    `do $$ declare d uuid := (select id from core.department where code = 'commercial');
         y int := extract(year from now() at time zone 'Asia/Riyadh')::int; p uuid;
     begin
       if perf.plan_of(d, y) is null then
         insert into perf.plan (department_id, year, name) values (d, y, 'TEST plan ' || y) returning id into p;
         perform perf.categories_seed(p);
       end if;
     end $$`,
  );
}
// money that was there before: the proof starts from figures that are not zero, as the live workspace does
if (!(await sql(`select 1 from finance.invoice where ref = 'MADEUP-BASE-1'`)).length) {
  const base = createClient(env.NEXT_PUBLIC_SUPABASE_URL ?? '', env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: 'api' },
  });
  await base.auth.signInWithPassword({ email: email('holder'), password: PASSWORD });
  await base.rpc('sign_in_complete', { p_provider: 'email', p_device_label: 'Enrichment proof' });
  const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric' }).format(new Date());
  const made = await base.rpc('finance_row_add', {
    p_table: 'invoice',
    p_fields: {
      ref: 'MADEUP-BASE-1',
      kind: 'transaction',
      status: 'Fully Paid',
      created_on: `${year}-01-10`,
      paid_on: `${year}-01-10`,
      total_sar: 1234,
      customer_name: 'Made-up Earlier Org',
    },
    p_reason: 'made up: money that was there before',
  });
  if (made.error) fail(`the base invoice was refused: ${made.error.message}`);
  const cost = await base.rpc('finance_row_add', {
    p_table: 'expense_line',
    p_fields: { invoice_id: made.data.id, expense_type: 'Hotel', status: 'Approved', amount_sar: 234 },
    p_reason: 'made up: its cost',
  });
  if (cost.error) fail(`the base cost was refused: ${cost.error.message}`);
  await base.auth.signOut({ scope: 'local' });
}

/** No sign-in may be left switched to a TEST user after a run (V656: the switch belongs to the device's sign-in). */
const leftSwitched = async () =>
  (await sql(`select count(*)::int as n from core.device_session where as_person_id is not null`))[0].n;
const run = (/** @type {string[]} */ args, /** @type {RegExp | null} */ refused = null) => {
  console.log(`\n$ enrich-test-data.mjs ${args.join(' ') || '(plan)'}`);
  const r = spawnSync('node', ['scripts/fixtures/enrich-test-data.mjs', ...args], {
    cwd: V2,
    encoding: 'utf8',
    env: {
      ...process.env,
      ENRICH_API_URL: env.NEXT_PUBLIC_SUPABASE_URL,
      ENRICH_PUBLISHABLE_KEY: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      ENRICH_EMAIL: email('holder'),
      ENRICH_PASSWORD: PASSWORD,
    },
  });
  process.stdout.write(r.stdout);
  if (refused) {
    if (r.status === 0) fail('a run that had to be refused went through');
    if (!refused.test(r.stderr)) fail(`the run was refused for another reason: ${r.stderr.trim()}`);
    process.stdout.write(`  (refused, as it must be: ${r.stderr.trim()})\n`);
  } else if (r.status !== 0) fail(`the script stopped: ${r.stderr.trim()}`);
  if (!/^enrich: signed in as Made-up Admin Account; switched to TEST Admin$/m.test(r.stdout))
    fail('the run did not say it switched to TEST Admin');
  if (!/^enrich: switched back to Made-up Admin Account: yes$/m.test(r.stdout))
    fail('the run did not prove its switch back');
  return r.stdout;
};
/** The three year-to-date figures a run printed first ("revenue  1,000 → …"). */
const figuresIn = (/** @type {string} */ text) =>
  Object.fromEntries(
    [...text.matchAll(/^\s+(revenue|cost|profit)\s+([\d,.-]+) →/gm)].map((m) => [
      m[1],
      Number(String(m[2]).replace(/,/g, '')),
    ]),
  );

const checked = async (/** @type {string[]} */ args, /** @type {RegExp | null} */ refused = null) => {
  const text = run(args, refused);
  const n = await leftSwitched();
  console.log(`enrich proof: sign-ins left switched after this run: ${n}`);
  if (n) fail('a sign-in was left switched to a TEST user');
  return text;
};
const start = figuresIn(await checked([]));
/** What stands on the three pages --pages fills, whose names are the script's own, read straight from the database. */
const onPages = async () =>
  (
    await sql(
      `select (select count(*)::int from pipeline.deal where title like 'TEST · %' and deleted_at is null) as deals,
              (select count(*)::int from pipeline.tender where title like 'TEST · %' and deleted_at is null) as tenders,
              (select count(*)::int from pipeline.opportunity where title like 'TEST · %' and deleted_at is null) as partnerships,
              (select count(*)::int from work.project where name like 'TEST · %' and deleted_at is null) as projects,
              (select count(*)::int from work.task where title like 'TEST · Project step · %' and deleted_at is null) as steps,
              (select count(*)::int from report.report where status = 'draft' and deleted_at is null) as drafts,
              (select count(*)::int from report.report where status <> 'draft') as issued`,
    )
  )[0];
const FILLED = { deals: 6, tenders: 3, partnerships: 3, projects: 4, steps: 4, drafts: 2, issued: 0 };
const EMPTY = { deals: 0, tenders: 0, partnerships: 0, projects: 0, steps: 0, drafts: 0, issued: 0 };
const pagesAre = async (/** @type {typeof FILLED} */ wanted, /** @type {string} */ when) => {
  const now = await onPages();
  console.log(`enrich proof: Pipeline, Projects and Reports ${when}: ${JSON.stringify(now)}`);
  if (JSON.stringify(now) !== JSON.stringify(wanted))
    fail(`${when}, the three pages should hold ${JSON.stringify(wanted)}`);
};
if (!start.revenue) fail('the proof did not start from figures above zero');
await checked(['--write']);
await pagesAre(FILLED, 'after the write');
// what the approved list promises, read straight from the database after the write
const open = await sql(
  `select p.full_name_en as who, count(*)::int as n
   from work.task t join core.person p on p.id = t.owner_id join work.task_status s on s.id = t.status_id
   where t.title like 'TEST · %' and t.title not like 'TEST · Project step · %' and t.deleted_at is null and s.meaning in ('not_started', 'in_progress')
   group by 1 order by 1`,
);
console.log(`\nenrich proof: open TEST tasks per person: ${open.map((r) => `${r.who} ${r.n}`).join(' · ')}`);
if (open.length !== 3 || open.some((r) => r.n !== 9)) fail('not every TEST person has nine open tasks');
const [blocked] = await sql(
  `select count(*)::int as n from work.task where title like 'TEST · %' and blocked_reason is not null and deleted_at is null`,
);
const [linked] = await sql(
  `select count(*)::int as n from finance.money_row where ref like 'TESTENR-%' and partner_id is not null`,
);
const [fromTask] = await sql(
  `select count(*)::int as n from perf.achievement where title like 'TEST · %' and source_task_id is not null and deleted_at is null`,
);
console.log(
  `enrich proof: blocked tasks ${blocked.n} (3 wanted) · test invoices linked to their TEST client ${linked.n} (6 wanted) · achievements logged from a task ${fromTask.n} (1 wanted)`,
);
if (blocked.n !== 3 || linked.n !== 6 || fromTask.n !== 1) fail('the written data is not what the list says');
// every write was the TEST Admin's, with the Admin account named behind it
const [logged] = await sql(
  `select count(*)::int as n,
          count(*) filter (where r.actor_id <> (select id from core.person where full_name_en = 'TEST Admin' and is_test))::int as other
   from audit.request r where r.switched_by = (select id from core.person where full_name_en = 'Made-up Admin Account')`,
);
console.log(
  `enrich proof: log entries made while switched ${logged.n}, of them not as TEST Admin ${logged.other} (0 wanted)`,
);
if (!logged.n || logged.other) fail('the writes were not logged as TEST Admin with the Admin account named');
// the go-live reset takes it all: every table a row was added to is one that scripts/ops/reset-scope.json wipes
const fate = fates(JSON.parse(fs.readFileSync(path.join(V2, 'scripts/ops/reset-scope.json'), 'utf8')));
const filled = (
  await sql(
    `select distinct c.table_name as t from audit.change c join audit.request r on r.id = c.request_id
     where c.action = 'insert' and r.switched_by is not null order by 1`,
  )
).map((r) => String(r.t));
const stays = filled.filter((t) => fate.get(t)?.fate !== 'wipe');
console.log(
  `enrich proof: tables given example data ${filled.length} · of them not wiped by the go-live reset ${stays.length} (0 wanted)`,
);
if (!filled.includes('report.report') || !filled.includes('pipeline.deal') || !filled.includes('work.project'))
  fail(`the log does not name the tables that were filled: ${filled.join(', ')}`);
if (stays.length) fail(`the go-live reset would leave example data in ${stays.join(', ')}`);
const second = await checked(['--write']);
if (
  !/to add: 0 organisations \(of 6\), 0 tasks \(of 33\), 0 projects \(of 4\) with 0 steps \(of 4\), 0 achievements \(of 6\), 0 pipeline cards \(of 12\), 0 reports \(of 2\), 0 invoices \(of 6\)/.test(
    second,
  )
)
  fail('a second --write found something to add');
await checked(['--clean']);
await pagesAre(EMPTY, 'after the clean');
// a run refused part-way, after the switch: one of the six test invoices on its own makes the plan stop — it must
// still switch back
const lone = createClient(env.NEXT_PUBLIC_SUPABASE_URL ?? '', env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
  db: { schema: 'api' },
});
await lone.auth.signInWithPassword({ email: email('holder'), password: PASSWORD });
await lone.rpc('sign_in_complete', { p_provider: 'email', p_device_label: 'Enrichment proof' });
const one = await lone.rpc('finance_row_add', {
  p_table: 'invoice',
  p_fields: { ref: 'TESTENR-0001', kind: 'transaction', status: 'Draft', created_on: '2026-01-05', total_sar: 1 },
  p_reason: 'made up: one test invoice on its own',
});
if (one.error) fail(`the lone invoice was refused: ${one.error.message}`);
await checked([], /some of the six test invoices are there and some are not/);
const gone = await lone.rpc('finance_rows_remove', { p_table: 'invoice', p_ids: [one.data.id], p_reason: 'made up' });
if (gone.error) fail(`the lone invoice could not be removed: ${gone.error.message}`);
// --pages (V815): Pipeline, Projects and Reports alone, on a TEST client somebody else added. It is refused while there
// is none; it adds no organisation, no other task and no money; a second write adds nothing; its clean takes its own
// names away and leaves that client, and a card somebody else named TEST, where they are.
await checked(['--pages', '--write'], /no TEST client was found/);
await pagesAre(EMPTY, 'after a run with no client to hang them on');
const theirs = await lone.rpc('partner_create', {
  p_partner: {
    trade_name_en: 'TEST · Somebody else added this',
    trade_name_ar: 'تجربة · أضافها غيره',
    sides: [{ side: 'client', type: 'corporate' }],
  },
  p_reason: 'made up: a TEST client from before',
});
if (theirs.error) fail(`the TEST client was refused: ${theirs.error.message}`);
const [source] = await sql(`select key from pipeline.source where active and deleted_at is null order by sort limit 1`);
const card = await lone.rpc('pipeline_card_save', {
  p_board: 'corporate',
  p_id: null,
  p_values: { title: 'TEST · Somebody else’s card', partner_id: theirs.data.id, source: source.key },
});
if (card.error) fail(`the card from before was refused: ${card.error.message}`);
await checked(['--pages']);
await checked(['--pages', '--write']);
await pagesAre({ ...FILLED, deals: FILLED.deals + 1 }, 'after --pages --write');
const beside = async () =>
  (
    await sql(
      `select (select count(*)::int from partner.partner where trade_name_en like 'TEST · %' and deleted_at is null) as organisations,
              (select count(*)::int from work.task where title like 'TEST · %' and title not like 'TEST · Project step · %' and deleted_at is null) as tasks,
              (select count(*)::int from finance.invoice where ref like 'TESTENR-%' and deleted_at is null) as invoices`,
    )
  )[0];
if (JSON.stringify(await beside()) !== JSON.stringify({ organisations: 1, tasks: 0, invoices: 0 }))
  fail(`--pages wrote beside its three pages: ${JSON.stringify(await beside())}`);
if (
  !/ 0 projects \(of 4\) with 0 steps \(of 4\), .* 0 pipeline cards \(of 12\), 0 reports \(of 2\)/.test(
    await checked(['--pages', '--write']),
  )
)
  fail('a second --pages --write found something to add');
// what somebody else has begun since is theirs, and the clean leaves it and says so: the next month's report, which the
// app starts with the open challenges of the one before; a target typed in the quarter's draft; a line typed in the
// month's; and a task of their own in an example project
const ask = async (/** @type {string} */ door, /** @type {Record<string, unknown>} */ args) => {
  const r = await lone.rpc(door, args);
  if (r.error) fail(`${door} refused: ${r.error.message} ${r.error.details ?? ''}`);
  return /** @type {any} */ (r.data);
};
const drafts = async () =>
  await sql(
    `select r.id, k.months, k.id as kind, (r.period_end + 1)::text as next_from from report.report r join report.kind k on k.id = r.kind_id
     where r.status = 'draft' and r.deleted_at is null order by r.created_at`,
  );
const month = (await drafts()).find((d) => d.months === 1);
const quarter = (await drafts()).find((d) => d.months === 3);
const next = await ask('report_add', { p_kind: month?.kind, p_start: month?.next_from });
const carried = await sql(`select body from report.line where report_id = $1 and deleted_at is null`, [next.id]);
if (carried.length) fail(`the next report took over example lines: ${carried.map((l) => l.body).join(', ')}`);
// even one that holds the example challenges, as when somebody reopened them first, is not the script's
const pageOf = async (/** @type {string} */ id, /** @type {string} */ type) => {
  const whole = await ask('report', { p_id: id });
  return { version: whole.version, section: whole.sections.find((/** @type {any} */ s) => s.type === type) };
};
const typeIn = async (/** @type {string} */ id, /** @type {string} */ type, /** @type {any[]} */ lines) => {
  const p = await pageOf(id, type);
  await ask('report_lines_save', { p_id: id, p_version: p.version, p_section: p.section.id, p_lines: lines });
};
await typeIn(next.id, 'challenges', [{ id: null, body: 'TEST · Two venues answered late', open: true }]);
const plan = await pageOf(quarter?.id, 'plan_indicators');
const target = async (/** @type {number | null} */ amount) =>
  await ask('report_figures_save', {
    p_id: quarter?.id,
    p_version: (await pageOf(quarter?.id, 'plan_indicators')).version,
    p_rows: [{ id: plan.section.data.rows[0].id, target: amount }],
  });
await target(12345);
const before = (await pageOf(month?.id, 'next_targets')).section.data.lines;
await typeIn(month?.id, 'next_targets', [...before, { id: null, body: 'A line of their own', open: true }]);
const [season] = await sql(
  `select id from work.project where name = 'TEST · Regional events season' and deleted_at is null`,
);
const own = await ask('task_create', { p_values: { title: 'A task of their own', project_id: season.id } });
const careful = await checked(['--pages', '--clean']);
if (!/somebody has typed in them since: 2 draft/.test(careful))
  fail('the clean did not say that it left two drafts somebody had typed in');
if (!/a task of their own in them: TEST · Regional events season$/m.test(careful))
  fail('the clean did not say that it left the project with a task of somebody’s own');
await pagesAre({ ...EMPTY, deals: 1, projects: 1, drafts: 3 }, 'after a --pages --clean among other people’s work');
// their own things out of the way, the next clean takes the rest, and still not the next month's report
await target(null);
await typeIn(month?.id, 'next_targets', before);
await ask('tasks_remove', { p_ids: [own.id], p_reason: 'made up' });
await checked(['--pages', '--clean']);
await pagesAre({ ...EMPTY, deals: 1, drafts: 1 }, 'after the clean that followed');
if ((await drafts())[0]?.id !== next.id) fail('the clean took the report somebody else had started');
await ask('report_remove', { p_id: next.id, p_version: (await pageOf(next.id, 'challenges')).version });
await pagesAre({ ...EMPTY, deals: 1 }, 'after --pages --clean');
if ((await beside()).organisations !== 1) fail('--pages --clean took away an organisation it did not add');
for (const [door, args] of /** @type {[string, any][]} */ ([
  ['pipeline_remove', { p_entity: 'deal', p_ids: [card.data.id], p_reason: 'made up' }],
  ['partner_remove', { p_id: theirs.data.id, p_reason: 'made up' }],
])) {
  const r = await lone.rpc(door, args);
  if (r.error) fail(`${door} refused: ${r.error.message}`);
}
await lone.auth.signOut({ scope: 'local' });
// an admin who is not on the switch list is refused before anything is read or written as a TEST user
const holderId = (await sql(`select id from core.person where full_name_en = 'Made-up Admin Account'`))[0].id;
await sql(`delete from core.test_switch_holder where person_id = $1`, [holderId]);
{
  console.log('\n$ enrich-test-data.mjs (plan), the account taken off the switch list');
  const r = spawnSync('node', ['scripts/fixtures/enrich-test-data.mjs'], {
    cwd: V2,
    encoding: 'utf8',
    env: {
      ...process.env,
      ENRICH_API_URL: env.NEXT_PUBLIC_SUPABASE_URL,
      ENRICH_PUBLISHABLE_KEY: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      ENRICH_EMAIL: email('holder'),
      ENRICH_PASSWORD: PASSWORD,
    },
  });
  if (r.status === 0 || !/not on the test-user switch list/.test(r.stderr))
    fail(`an account off the switch list was not refused: ${r.stderr.trim()}`);
  if (/^enrich \(plan\)/m.test(r.stdout)) fail('an account off the switch list read the plan');
  console.log(`  (refused, as it must be: ${r.stderr.trim()})`);
  const n = await leftSwitched();
  console.log(`enrich proof: sign-ins left switched after this run: ${n}`);
  if (n) fail('a sign-in was left switched to a TEST user');
}
await sql(`insert into core.test_switch_holder (person_id, note) values ($1, 'made up: the enrichment proof')`, [
  holderId,
]);
const end = figuresIn(await checked([]));
console.log(
  `\nenrich proof: Finance year to date before ${JSON.stringify(start)} · after write and clean ${JSON.stringify(end)}`,
);
if (JSON.stringify(start) !== JSON.stringify(end)) fail('the figures did not return to where they started');
await db.end();
console.log(
  'enrich proof: the figures returned exactly to where they started; a second write added nothing; every run switched back, the refused one too, and no sign-in was left switched.',
);
