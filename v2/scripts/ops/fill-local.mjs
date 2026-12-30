#!/usr/bin/env node
// @ts-check
// For the rehearsal (V562): puts made-up rows into every table of the app that is still empty, and a few uploaded
// files, so the backup, the restore and the reset are proven on a database where no table is empty. Local stack only.
//
//   node scripts/ops/fill-local.mjs    needs BACKUP_DB_URL, BACKUP_API_URL and SUPABASE_SECRET_KEY of the local stack
//
// The rows are written past the app's doors on purpose: a rehearsal needs a row in each table and awkward ones in the
// lists that stay (a TEST department with its plan, team and setting), not a believable day of work. It only adds.
import crypto from 'node:crypto';
import { fileApi } from './backup.mjs';
import { appTables, connect, isLocal, q } from './database.mjs';
import { sha256 } from './store.mjs';

const url = process.env.BACKUP_DB_URL ?? '';
const api = process.env.BACKUP_API_URL ?? '';
if (!isLocal(url) || !isLocal(api)) {
  console.error('fill: made-up rows go into the local stack only');
  process.exit(1);
}
const db = await connect(url);
const say = (/** @type {string} */ s) => console.log(`fill: ${s}`);
await db.query('set session_replication_role = replica');

/** Values a table's own checks ask for and no rule below can guess. @type {Record<string, Record<string, unknown>>} */
const GIVEN = {
  'appraisal.cycle': { starts_on: '2026-04-01', ends_on: '2027-03-31' },
  'finance.month_close': { month: '2026-01-01', snapshot: '[]' },
  'finance.import_difference': { field: 'made_up' },
  'finance.billing_proposal': { transaction_ids: `{${crypto.randomUUID()}}` },
  'core.person_page_level': { level: 'view' },
  'core.team_page_level': { level: 'view' },
  'my.note': { body: 'Made up' },
  'partner.match_pin': { source_table: 'finance.invoice' },
  'my.carry': { carried_to: '2026-06-01' },
  'report.report': { period_start: '2026-01-01', period_end: '2026-02-01', number: null, issued_by: null },
};

const COLUMNS = `
  select a.attname as name, pg_catalog.format_type(a.atttypid, null) as type, a.attnotnull as needed,
    a.atthasdef or a.attidentity <> '' as has,
    (select pg_catalog.pg_get_constraintdef(k.oid) from pg_catalog.pg_constraint k
       where k.conrelid = a.attrelid and k.contype = 'c' and k.conkey = array[a.attnum]
       order by (pg_catalog.pg_get_constraintdef(k.oid) like '%ARRAY[%') desc limit 1) as chk,
    (select k.confrelid::pg_catalog.regclass::text || ' ' || r.attname from pg_catalog.pg_constraint k
       join pg_catalog.pg_attribute r on r.attrelid = k.confrelid and r.attnum = k.confkey[1]
       where k.conrelid = a.attrelid and k.contype = 'f' and a.attnum = k.conkey[1] limit 1) as ref
  from pg_catalog.pg_attribute a
  where a.attrelid = $1::pg_catalog.regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''`;

/** @param {{ name: string, type: string, chk: string | null }} c @param {number} n @returns {unknown} */
function guess(c, n) {
  const pick = /ARRAY\['([^']+)'/.exec(c.chk ?? '')?.[1];
  if (pick) return pick;
  if (c.type === 'uuid') return crypto.randomUUID();
  if (/int|numeric|double/.test(c.type)) return n + 1;
  if (c.type === 'boolean') return false;
  if (/^(date|timestamp)/.test(c.type)) return `2026-0${n + 1}-01`;
  if (c.type === 'jsonb' || c.type.endsWith('[]')) return '{}';
  return `made_up_${n}`;
}

/** @param {string} t @param {number} n @returns {Promise<void>} */
async function row(t, n) {
  const cols = (await db.query(COLUMNS, [t])).rows;
  /** @type {Record<string, unknown>} */
  const v = {};
  /** @type {string[]} */
  const optional = [];
  for (const c of cols) {
    const given = GIVEN[t]?.[c.name];
    if (given !== undefined) v[c.name] = given;
    else if (/^(deleted_|version$|updated_)/.test(c.name) || (c.has && !c.ref)) continue;
    else if (c.ref) {
      const [to, field] = c.ref.split(' ');
      const where = to === 'core.person' ? `where kind = 'staff'` : '';
      const { rows } = await db.query(
        `select "${field}"::text as x from ${q(to)} ${where} order by 1 offset $1 limit 1`,
        [n + Object.keys(v).filter((k) => cols.find((x) => x.name === k)?.ref === c.ref && c.needed).length],
      );
      if (rows[0]) v[c.name] = rows[0].x;
      if (rows[0] && !c.needed) optional.push(c.name);
    } else if (c.needed) v[c.name] = guess(c, n);
  }
  for (;;) {
    const names = Object.keys(v);
    try {
      await db.query(
        `insert into ${q(t)} (${names.map((c) => `"${c}"`).join(', ')})
         values (${names.map((_, i) => `$${i + 1}`).join(', ')})`,
        Object.values(v),
      );
      return;
    } catch (e) {
      // a check that allows only some of the optional links: leave one out and try again
      const without = optional.pop();
      if (!without) throw e;
      v[without] = null;
    }
  }
}

// ---------------------------------------------------------------- uploaded files, with the record the app keeps
const known = (await db.query(`select count(*)::int as n from core.file`)).rows[0].n;
if (!known) {
  const store = fileApi(api, String(process.env.SUPABASE_SECRET_KEY));
  /** @type {[string, string, Buffer][]} */
  const samples = [
    ['files', 'application/pdf', Buffer.from('%PDF-1.4 made up')],
    ['files', 'text/csv', Buffer.from('ref,amount\nMADEUP-1,10\n')],
    ['files', 'application/octet-stream', crypto.randomBytes(300_000)],
    ['images', 'image/png', Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')],
  ];
  for (const [bucket, mime, body] of samples) {
    const at = `${crypto.randomUUID()}/${crypto.randomUUID()}`;
    const up = await store.from(bucket).upload(at, body, { contentType: mime });
    if (up.error) throw new Error(up.error.message);
    await db.query(
      `insert into core.file (bucket, path, original_name, kind_id, mime, size_bytes, status, sensitivity,
         stored_at, sha256, created_by)
       select $1, $2, 'made up', (select id from core.file_kind order by key limit 1), $3, $4, 'stored', 'normal',
         pg_catalog.now(), $5, p.id
       from core.person p where p.kind = 'staff' order by p.id limit 1`,
      [bucket, at, mime, body.length, sha256(body)],
    );
  }
  say(`${samples.length} files uploaded`);
}

// ---------------------------------------------------------------- a row or two in every table that has none
let left = new Map((await appTables(db)).map((t) => [t, '']));
for (let round = 0; left.size && round < 6; round++) {
  const next = new Map();
  for (const t of left.keys()) {
    if ((await db.query(`select 1 from ${q(t)} limit 1`)).rowCount) continue;
    try {
      await row(t, 0);
    } catch (e) {
      next.set(t, e instanceof Error ? e.message : String(e));
      continue;
    }
    // a second one where the table allows it
    await row(t, 1).catch(() => {});
  }
  left = next;
}

// ---------------------------------------------------------------- awkward rows in the lists that stay
const one = async (/** @type {string} */ sql, /** @type {unknown[]} */ params = []) =>
  (await db.query(sql, params)).rows[0]?.id;
if (!(await one(`select id from core.department where code = 'test_leftover'`))) {
  await db.query('begin');
  const who = await one(`select id from core.person where kind = 'staff' order by id limit 1`);
  const dep = await one(
    `insert into core.department (code, name_en, name_ar, created_by, head_person_id)
     values ('test_leftover', 'TEST Leftover', 'تجريبي', $1, $1) returning id`,
    [who],
  );
  await one(
    `insert into core.team (department_id, code, name_en, name_ar, created_by, lead_person_id)
     values ($2, 'made_up_team', 'Made-up team', 'فريق', $1, $1) returning id`,
    [who, dep],
  );
  await one(
    `insert into core.setting (key, department_id, value, valid_from, reason, created_by)
     select key, $2, value, valid_from, 'made up', $1 from core.setting
     where department_id is null and key = 'work.late_days' limit 1 returning id`,
    [who, dep],
  );
  const plan = await one(
    `insert into perf.plan (department_id, year, name, created_by) values ($2, 2026, 'Made-up plan', $1) returning id`,
    [who, dep],
  );
  const kpi = `insert into perf.achievement_category
    (plan_id, parent_id, code, name_en, name_ar, line_template_en, line_template_ar, created_by)
    values ($1, $2, $3, 'Made-up KPI', 'مؤشر', 'Made up', 'وهمي', $4) returning id`;
  await one(kpi, [plan, await one(kpi, [plan, null, 'ZZ', who]), 'ZZ-1', who]);
  // lists a person changed: they stay, but nobody who goes may still be named on them
  await db.query(`update core.department set head_person_id = $1, created_by = $1 where id <> $2`, [who, dep]);
  await db.query(`update core.team set lead_person_id = $1 where lead_person_id is null`, [who]);
  await db.query(`update work.priority set updated_by = $1, updated_at = pg_catalog.now() where id is not null`, [who]);
  await db.query(`update pipeline.board set updated_by = $1 where id is not null`, [who]);
  await db.query(`update work.task_template set owner_id = $1 where for_each is null`, [who]);
  await db.query(`update work.task_template set active = true where for_each is null and rule is not null`);
  await db.query('commit');
}
await db.query('set session_replication_role = origin');
for (const [t, why] of left) say(`still empty: ${t} (${why})`);
say(left.size ? `${left.size} table(s) still empty` : 'every table has rows');
await db.end();
if (left.size) process.exit(1);
