#!/usr/bin/env node
// @ts-check
// The go-live reset (V562): wipes the work, keeps the set-up. What stays and what goes is scripts/ops/reset-scope.json.
//
//   node scripts/ops/reset.mjs preview    counts of what would go and stay, and today's confirmation code. Writes nothing
//   node scripts/ops/reset.mjs run --confirm <code> [--go-live-on YYYY-MM-DD]
//   node scripts/ops/reset.mjs files      only the last step again: empties the file stores when the records are gone
//
// It needs RESET_DB_URL, RESET_API_URL, RESET_SECRET_KEY and RESET_KEEP_EMAILS (the accounts that stay, comma
// separated, at least one of them an admin), and the backup store and BACKUP_PASSPHRASE as scripts/ops/backup.mjs.
//
// `run` refuses unless ALL of these hold:
//   · the newest backup is under three hours old, opens with the passphrase, holds exactly what the database holds
//     now, and has been restored into a separate database and compared (restore.mjs --drill);
//   · the code of a preview made today on this very content is given back;
//   · on the live project, the owner has typed that code himself as RESET_OWNER_GO: a code given as an argument is not
//     his word, and is refused there.
// All of it is one transaction: what cannot be proven at the end (a link to nothing, a kept row that names something
// wiped, a changed setting, a count that is off) undoes everything. The files are emptied after it, by Supabase's own
// door. Nothing is written back from a backup here: restore.mjs brings one back, into an empty project.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUCKETS, fileApi, inPrivate, openBackup } from './backup.mjs';
import { appTables, connect, fingerprints, isLive, isLocal, q } from './database.mjs';
import { PREFIX, stamps, storeFrom } from './store.mjs';

const SCOPE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'reset-scope.json');
const SYSTEM = '00000000-0000-4000-8000-000000000001';
const MAX_AGE_MS = 3 * 3_600_000;

/**
 * @typedef {'keep' | 'people' | 'wipe'} Fate
 * @typedef {{ keep: Record<string, string[]>, people: Record<string, string[]>, wipe: Record<string, string[]>,
 *   not_ours: string[], goes_with: string[], switched_off_without: string[], changes_by_itself: string[],
 *   kept_accounts_choose_a_new_password: boolean }} Scope
 * @typedef {{ table: string, column: string, needed: boolean, to: string, toColumn: string }} Link
 * @typedef {{ group: string, fate: Fate, tables: { table: string, before: number, go: number }[] }} Group
 * @typedef {{ groups: Group[], gone: Map<string, Set<string>>, blanked: { link: Link, rows: number, off: boolean }[],
 *   handed: number, kept: { id: string, admin: boolean, auth: string[] }[], signIns: number, files: number,
 *   unmarked: number, named: { table: string, rows: number }[], code: string }} Preview
 */

/** Table → what happens to it; an error for a table in two lists.
 * @param {Scope} scope @returns {Map<string, { fate: Fate, group: string }>} */
export function fates(scope) {
  /** @type {Map<string, { fate: Fate, group: string }>} */
  const out = new Map();
  for (const fate of /** @type {Fate[]} */ (['keep', 'people', 'wipe'])) {
    for (const [group, tables] of Object.entries(scope[fate])) {
      for (const t of tables) {
        if (out.has(t)) throw new Error(`reset-scope.json has ${t} twice`);
        out.set(t, { fate, group });
      }
    }
  }
  return out;
}

/** Why the scope does not fit this database: a table nobody decided about, one that is not there, or something kept
 * that cannot stand without something wiped. @param {Scope} scope @param {string[]} tables @param {Link[]} links
 * @returns {string[]} */
export function scopeProblems(scope, tables, links) {
  const map = fates(scope);
  const known = tables.filter((t) => !scope.not_ours.includes(t) && !t.startsWith('supabase_migrations.'));
  const out = known.filter((t) => !map.has(t)).map((t) => `${t} stands in no list`);
  out.push(...[...map.keys()].filter((t) => !tables.includes(t)).map((t) => `${t} is not a table of this database`));
  for (const l of links) {
    if (map.get(l.table)?.fate === 'wipe' || !map.has(l.table)) continue;
    if (l.needed && map.get(l.to)?.fate === 'wipe') out.push(`${l.table} cannot stay while ${l.to} goes (${l.column})`);
  }
  return out;
}

/** A column that says who made or changed a row: handed to the System account when that person goes. @param {string} c */
export const madeBy = (c) => /_by$/.test(c);

/** The code a preview gives: of today, of this database, and of exactly this content.
 * @param {string} day @param {string} content @returns {string} */
export function codeOf(day, content) {
  return `RESET-${day}-${crypto.createHash('sha256').update(content).digest('hex').slice(0, 10).toUpperCase()}`;
}

/** Why the confirmation is refused, or null. On the live project only the owner's own typing counts.
 * @param {{ live: boolean, code: string, argument?: string, ownerGo?: string }} o @returns {string | null} */
export function unconfirmed({ live, code, argument, ownerGo }) {
  if (live) {
    if (!ownerGo) return 'the owner has not given his go: RESET_OWNER_GO is not set';
    if (ownerGo.trim() !== code) return "the owner's go is for another preview: preview again and ask him again";
    return null;
  }
  if (!argument) return 'nothing is wiped without --confirm <the code of a preview>';
  return argument === code ? null : 'the code is of another preview: what would go has changed, preview again';
}

/** Why the newest backup is not good enough to wipe on, or null.
 * @param {{ takenAt: number, now: number, sealed: string, drill: { sha256?: string } | null,
 *   then: Record<string, import('./database.mjs').Print>, today: Record<string, import('./database.mjs').Print>,
 *   moving: string[] }} o @returns {string | null} */
export function backupProblem({ takenAt, now, sealed, drill, then, today, moving }) {
  if (!(now - takenAt < MAX_AGE_MS) || takenAt > now + 60_000) return 'the newest backup is older than three hours';
  if (!drill || drill.sha256 !== sealed) return 'the newest backup has not been restored and compared yet';
  const off = Object.keys(today).filter(
    (t) => !moving.includes(t) && (then[t]?.md5 !== today[t]?.md5 || then[t]?.rows !== today[t]?.rows),
  );
  return off.length ? `changed since the backup was taken: ${off.join(', ')}` : null;
}

/** @param {import('pg').Client} db @returns {Promise<Link[]>} every link from a table of the app to another */
async function readLinks(db) {
  const { rows } = await db.query(
    `select n.nspname || '.' || c.relname as "table", a.attname as "column", a.attnotnull as needed,
            fn.nspname || '.' || fc.relname as "to", fa.attname as "toColumn"
     from pg_catalog.pg_constraint k
     join pg_catalog.pg_class c on c.oid = k.conrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     join pg_catalog.pg_class fc on fc.oid = k.confrelid join pg_catalog.pg_namespace fn on fn.oid = fc.relnamespace
     cross join lateral unnest(k.conkey, k.confkey) as p (col, fcol)
     join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = p.col
     join pg_catalog.pg_attribute fa on fa.attrelid = k.confrelid and fa.attnum = p.fcol
     where k.contype = 'f' order by 1, 2`,
  );
  return rows;
}

/** Rows of the kept lists that are test leftovers: named TEST. @param {import('pg').Client} db @param {string} t */
async function namedTest(db, t) {
  const { rows: cols } = await db.query(
    `select attname from pg_catalog.pg_attribute where attrelid = $1::pg_catalog.regclass and not attisdropped
     and attname in ('name', 'name_en', 'title', 'title_en', 'label_en')`,
    [t],
  );
  if (!cols.length) return [];
  const test = cols.map((c) => `"${c.attname}" ~ '^\\s*(TEST|Test)\\M'`).join(' or ');
  return (await db.query(`select id::text as id from ${q(t)} where ${test}`)).rows.map((r) => r.id);
}

/** What the reset would do, worked out by reading only. @param {import('pg').Client} db @param {Scope} scope
 * @param {string[]} emails @returns {Promise<Preview>} */
export async function preview(db, scope, emails) {
  const map = fates(scope);
  const tables = await appTables(db);
  const links = (await readLinks(db)).filter((l) => map.has(l.table));
  const problems = scopeProblems(scope, tables, links);
  if (problems.length) throw new Error(`reset-scope.json does not fit this database: ${problems.join(' · ')}`);

  // ---- the accounts that stay
  const wanted = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!wanted.length) throw new Error('RESET_KEEP_EMAILS names no account: everyone would be locked out');
  const { rows: found } = await db.query(
    `select p.id::text as id, pg_catalog.lower(e.email::text) as email, coalesce(r.is_admin, false) as admin,
       p.is_test or p.account = 'test_account' or p.full_name_en ~* '^\\s*test\\M' as test,
       p.can_sign_in and p.active and p.deleted_at is null and p.left_on is null as open,
       array(select a.auth_user_id::text from core.person_auth a join auth.users u on u.id = a.auth_user_id
             where a.person_id = p.id) as auth
     from core.person_email e join core.person p on p.id = e.person_id left join core.role r on r.id = p.role_id
     where e.deleted_at is null and pg_catalog.lower(e.email::text) = any ($1)`,
    [wanted],
  );
  const missing = wanted.length - new Set(found.map((f) => f.email)).size;
  if (missing) throw new Error(`${missing} of the accounts to keep is not in the app`);
  if (found.some((f) => f.test)) throw new Error('an account to keep is a TEST account: those all go');
  if (!found.some((f) => f.admin && f.open && f.auth.length))
    throw new Error('no account to keep is an admin who can sign in: everyone would be locked out');
  const kept = [...new Map(found.map((f) => [f.id, f])).values()];
  const stay = [
    ...kept.map((k) => k.id),
    ...(await db.query(`select id::text as id from core.person where kind = 'system'`)).rows.map((r) => r.id),
  ];

  // ---- the rows of kept tables that go: of people who go, named TEST, or standing on such a row
  /** @type {Map<string, Set<string>>} */
  const gone = new Map();
  const add = (/** @type {string} */ t, /** @type {string[]} */ ids) => {
    const set = gone.get(t) ?? new Set();
    const before = set.size;
    for (const i of ids) set.add(i);
    gone.set(t, set);
    return set.size > before;
  };
  /** @type {{ table: string, rows: number }[]} */
  const named = [];
  for (const [t, { fate }] of map) {
    if (fate === 'wipe') continue;
    if (fate === 'people') {
      const column = t === 'core.person' ? 'id' : 'person_id';
      const { rows } = await db.query(
        `select id::text as id from ${q(t)} where "${column}" is not null and not ("${column}"::text = any ($1))`,
        [stay],
      );
      add(
        t,
        rows.map((r) => r.id),
      );
    } else {
      const ids = await namedTest(db, t);
      if (ids.length) named.push({ table: t, rows: ids.length });
      add(t, ids);
    }
  }
  const staying = links.filter((l) => map.get(l.table)?.fate !== 'wipe');
  for (let more = true; more;) {
    more = false;
    for (const l of staying) {
      if (madeBy(l.column) || !(l.needed || scope.goes_with.includes(`${l.table}.${l.column}`))) continue;
      const target = gone.get(l.to);
      if (!target?.size) continue;
      const { rows } = await db.query(
        `select x.id::text as id from ${q(l.table)} x join ${q(l.to)} y on y."${l.toColumn}" = x."${l.column}"
         where y.id::text = any ($1)`,
        [[...target]],
      );
      more =
        add(
          l.table,
          rows.map((r) => r.id),
        ) || more;
    }
  }
  if (gone.get('core.person')?.size && stay.some((i) => gone.get('core.person')?.has(i)))
    throw new Error('an account to keep stands in a department or on a role that goes: move it first');

  // ---- links of the rows that stay to something that goes: blanked, or handed to the System account
  /** @type {Preview['blanked']} */
  const blanked = [];
  let handed = 0;
  for (const l of staying) {
    const wiped = map.get(l.to)?.fate === 'wipe';
    const target = gone.get(l.to);
    if (!wiped && !target?.size) continue;
    const { rows } = await db.query(
      `select count(*)::int as n from ${q(l.table)} x where x."${l.column}" is not null and not (x.id::text = any ($1))
       ${wiped ? '' : `and exists (select 1 from ${q(l.to)} y where y."${l.toColumn}" = x."${l.column}" and y.id::text = any ($2))`}`,
      wiped ? [[...(gone.get(l.table) ?? [])]] : [[...(gone.get(l.table) ?? [])], [...(target ?? [])]],
    );
    if (!rows[0].n) continue;
    if (l.to === 'core.person' && madeBy(l.column)) handed += rows[0].n;
    blanked.push({ link: l, rows: rows[0].n, off: scope.switched_off_without.includes(`${l.table}.${l.column}`) });
  }

  // ---- the counts
  /** @type {Map<string, Group>} */
  const groups = new Map();
  for (const [table, { fate, group }] of map) {
    const before = (await db.query(`select count(*)::int as n from ${q(table)}`)).rows[0].n;
    const go = fate === 'wipe' ? before : (gone.get(table)?.size ?? 0);
    const g = groups.get(group) ?? { group, fate, tables: [] };
    g.tables.push({ table, before, go });
    groups.set(group, g);
  }
  const auth = kept.flatMap((k) => k.auth);
  const signIns = (await db.query('select count(*)::int as n from auth.users where not (id::text = any ($1))', [auth]))
    .rows[0].n;
  const files = (await db.query('select count(*)::int as n from storage.objects where bucket_id = any ($1)', [BUCKETS]))
    .rows[0].n;
  const unmarked = (
    await db.query(
      `select count(*)::int as n from core.person
       where kind = 'staff' and not is_test and deleted_at is null and full_name_en ~* '^\\s*test\\M'`,
    )
  ).rows[0].n;
  const day = (
    await db.query(`select pg_catalog.to_char(pg_catalog.now() at time zone 'Asia/Riyadh', 'YYYYMMDD') as d`)
  ).rows[0].d;
  const list = [...groups.values()];
  const steady = list.flatMap((g) => g.tables).filter((t) => !scope.changes_by_itself.includes(t.table));
  const prints = await fingerprints(
    db,
    steady.map((t) => t.table),
  );
  const code = codeOf(day, JSON.stringify([scope, stay.sort(), steady, prints, files]));
  return { groups: list, gone, blanked, handed, kept, signIns, files, unmarked, named, code };
}

/** The preview in words. Counts only: this log may be public. @param {Preview} p @returns {string[]} */
export function inWords(p) {
  const n = (/** @type {number} */ x) => x.toLocaleString('en-US');
  const sum = (/** @type {Group} */ g, /** @type {'before' | 'go'} */ k) => g.tables.reduce((a, t) => a + t[k], 0);
  const out = [];
  for (const [fate, title] of /** @type {[Fate, string][]} */ ([
    ['wipe', 'GOES'],
    ['people', 'PEOPLE (only the accounts named stay)'],
    ['keep', 'STAYS'],
  ])) {
    out.push('', title);
    for (const g of p.groups.filter((x) => x.fate === fate)) {
      out.push(`  ${g.group}: ${n(sum(g, 'go'))} of ${n(sum(g, 'before'))} rows go`);
      for (const t of g.tables) if (t.before) out.push(`      ${t.table}  ${n(t.go)} of ${n(t.before)}`);
    }
  }
  out.push(
    '',
    `Uploaded files that go: ${n(p.files)}`,
    `Accounts that stay: ${p.kept.length} · sign-ins that go: ${n(p.signIns)}`,
    `People named TEST without the TEST mark: ${p.unmarked} (they go with the rest)`,
    ...p.named.map(
      (x) =>
        `Test leftovers in a list that stays: ${x.table}, ${x.rows} named TEST (they go, with what stands on them)`,
    ),
    `Links of kept rows handed to the System account: ${n(p.handed)}`,
    ...p.blanked
      .filter((b) => !(b.link.to === 'core.person' && madeBy(b.link.column)))
      .map(
        (b) => `Emptied on kept rows: ${b.link.table}.${b.link.column}, ${b.rows}${b.off ? ' (and switched off)' : ''}`,
      ),
  );
  return out;
}

/** Does it, in one transaction, and proves it before it is kept. @param {import('pg').Client} db @param {Scope} scope
 * @param {Preview} p @param {string} [goLiveOn] */
export async function apply(db, scope, p, goLiveOn) {
  const map = fates(scope);
  const staying = [...map].filter(([, f]) => f.fate !== 'wipe').map(([t]) => t);
  const auth = p.kept.flatMap((k) => k.auth);
  /** Columns the reset itself may change on a row that stays. @type {Map<string, Set<string>>} */
  const touched = new Map(staying.map((t) => [t, new Set(['updated_at'])]));
  for (const b of p.blanked) touched.get(b.link.table)?.add(b.link.column);
  for (const b of p.blanked) if (b.off) touched.get(b.link.table)?.add('active');
  touched.get('core.person_auth')?.add('must_change_password');
  /** Every kept row without those columns. @param {string} t */
  const content = async (t) =>
    (
      await db.query(
        `select count(*)::int as rows, pg_catalog.md5(coalesce(string_agg(h, '' order by h collate "C"), '')) as md5 from
         (select pg_catalog.md5((pg_catalog.to_jsonb(x) - $1::text[])::text) as h from ${q(t)} x where not (x.id::text = any ($2))) s`,
        [[...(touched.get(t) ?? [])], [...(p.gone.get(t) ?? [])]],
      )
    ).rows[0];
  /** @type {Record<string, { rows: number, md5: string }>} */
  const was = {};
  for (const t of staying) was[t] = await content(t);

  // every id that goes, to prove at the end that nothing kept still names one
  await db.query('create temp table going (id uuid primary key) on commit drop');
  for (const [t, { fate }] of map) {
    const has = await db.query(
      `select 1 from pg_catalog.pg_attribute where attrelid = $1::pg_catalog.regclass and attname = 'id' and atttypid = 'uuid'::pg_catalog.regtype`,
      [t],
    );
    if (!has.rowCount) continue;
    if (fate === 'wipe') await db.query(`insert into going select id from ${q(t)} on conflict do nothing`);
    else
      await db.query('insert into going select x::uuid from unnest($1::text[]) x on conflict do nothing', [
        [...(p.gone.get(t) ?? [])],
      ]);
  }

  // the app's own triggers rest (they log, and refuse to let a closed month or a sign-in link go); proven by hand below
  await db.query('set local session_replication_role = replica');
  for (const b of p.blanked) {
    const { table, column, to, toColumn } = b.link;
    const hand = to === 'core.person' && madeBy(column);
    await db.query(
      `update ${q(table)} x set "${column}" = ${hand ? `'${SYSTEM}'` : 'null'}${b.off ? ', active = false' : ''}
       where x."${column}" is not null and not (x.id::text = any ($1))
       and exists (select 1 from ${q(to)} y join going g on g.id = y.id where y."${toColumn}" = x."${column}")`,
      [[...(p.gone.get(table) ?? [])]],
    );
  }
  for (const [t, { fate }] of map) {
    if (fate === 'wipe') await db.query(`delete from ${q(t)} where true`);
    else if (p.gone.get(t)?.size)
      await db.query(`delete from ${q(t)} where id::text = any ($1)`, [[...(p.gone.get(t) ?? [])]]);
  }
  if (scope.kept_accounts_choose_a_new_password)
    await db.query('update core.person_auth set must_change_password = true where person_id = any ($1::uuid[])', [
      p.kept.map((k) => k.id),
    ]);
  // the automatic numbers of an emptied table start again
  const { rows: counters } = await db.query(
    `select s.oid::pg_catalog.regclass::text as seq, n.nspname || '.' || c.relname as "table"
     from pg_catalog.pg_class s join pg_catalog.pg_depend d on d.objid = s.oid and d.deptype in ('a', 'i')
     join pg_catalog.pg_class c on c.oid = d.refobjid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where s.relkind = 'S'`,
  );
  for (const s of counters) if (map.get(s.table)?.fate === 'wipe') await db.query(`alter sequence ${s.seq} restart`);

  // ---- the sign-ins: Supabase's own rules do the rest (sessions, tokens), and everyone is signed out
  await db.query('set local session_replication_role = origin');
  await db.query('delete from auth.users where not (id::text = any ($1))', [auth]);
  await db.query('delete from auth.sessions where true');
  await db.query('delete from auth.one_time_tokens where true');
  await db.query('delete from auth.flow_state where true');
  await db.query('delete from auth.audit_log_entries where true');

  // ---- the proof
  /** @type {string[]} */
  const wrong = [];
  for (const g of p.groups) {
    for (const t of g.tables) {
      const now = (await db.query(`select count(*)::int as n from ${q(t.table)}`)).rows[0].n;
      const expected = scope.changes_by_itself.includes(t.table) && g.fate === 'wipe' ? 0 : t.before - t.go;
      if (now !== expected) wrong.push(`${t.table} holds ${now} rows, not ${expected}`);
    }
  }
  for (const t of staying) {
    const now = await content(t);
    if (now.md5 !== was[t]?.md5) wrong.push(`something else changed in ${t}`);
  }
  for (const l of await readLinks(db)) {
    if (!map.has(l.table)) continue;
    const { rows } = await db.query(
      `select count(*)::int as n from ${q(l.table)} x where x."${l.column}" is not null
       and not exists (select 1 from ${q(l.to)} y where y."${l.toColumn}" = x."${l.column}")`,
    );
    if (rows[0].n) wrong.push(`${l.table}.${l.column} points at nothing in ${rows[0].n} row(s)`);
  }
  for (const t of staying) {
    const { rows } = await db.query(
      `select count(distinct x.id)::int as n from ${q(t)} x
       cross join lateral pg_catalog.regexp_matches(x::text, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'g') m
       join going g on g.id::text = m[1]`,
    );
    if (rows[0].n) wrong.push(`${rows[0].n} row(s) of ${t} still name something that went`);
  }
  if (wrong.length) throw new Error(`nothing was wiped, because the result would be wrong: ${wrong.join(' · ')}`);

  // ---- the first line of the new log
  await db.query(`select audit.begin('system', 'golive.reset')`);
  if (goLiveOn) {
    // a setting's row never changes: the old one is closed and a new one written, as the app's own save does
    await db.query(
      `update core.setting set deleted_at = pg_catalog.now(), deleted_by = $1, delete_reason = 'replaced'
       where key = 'app.go_live_on' and department_id is null and deleted_at is null`,
      [SYSTEM],
    );
    await db.query(
      `insert into core.setting (key, value, valid_from, reason)
       values ('app.go_live_on', pg_catalog.to_jsonb($1::text), core.riyadh_today(), 'golive.reset')`,
      [goLiveOn],
    );
    const { rows } = await db.query(
      `select core.setting_at('app.go_live_on', null, core.riyadh_today()) #>> '{}' as day`,
    );
    if (rows[0].day !== goLiveOn) throw new Error('nothing was wiped: the go-live date did not take');
  }
  await db.query('select audit.end()');
}

/** Empties the app's file stores by Supabase's own door, once no record points at a file.
 * @param {import('pg').Client} db @param {string} apiUrl @param {string} key @returns {Promise<number>} */
export async function emptyFiles(db, apiUrl, key) {
  const left = (await db.query('select count(*)::int as n from core.file')).rows[0].n;
  if (left) throw new Error('the app still has file records: the stores are emptied only after a reset');
  const api = fileApi(apiUrl, key);
  let removed = 0;
  for (const bucket of BUCKETS) {
    for (;;) {
      const names = (
        await db.query('select name from storage.objects where bucket_id = $1 order by name limit 200', [bucket])
      ).rows.map((r) => r.name);
      if (!names.length) break;
      const r = await api.from(bucket).remove(names);
      if (r.error) throw new Error(`the files could not be removed (${r.error.message})`);
      if (!r.data.length) throw new Error('the file store removed nothing');
      removed += r.data.length;
    }
  }
  return removed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const mode = process.argv[2];
  const option = (/** @type {string} */ n) => {
    const i = process.argv.indexOf(n);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  /** @type {import('pg').Client | null} */
  let db = null;
  try {
    if (!['preview', 'run', 'files'].includes(String(mode))) throw new Error('say preview, run or files');
    const need = ['RESET_DB_URL', ...(mode === 'preview' ? [] : ['RESET_API_URL', 'RESET_SECRET_KEY'])];
    const missing = need.filter((k) => !env[k]);
    if (missing.length) throw new Error(`not set: ${missing.join(', ')}`);
    const dbUrl = String(env.RESET_DB_URL);
    const apiUrl = String(env.RESET_API_URL);
    const live = isLive(dbUrl);
    if (!live && !isLocal(dbUrl)) throw new Error('this is neither the live project nor a copy on this machine');
    if (mode !== 'preview' && (isLive(apiUrl) !== live || isLocal(apiUrl) === live))
      throw new Error('the database and the file store are not of the same project');
    const goLiveOn = option('--go-live-on') ?? (env.RESET_GO_LIVE_ON || undefined);
    if (goLiveOn && !/^\d{4}-\d{2}-\d{2}$/.test(goLiveOn)) throw new Error('--go-live-on is a day, YYYY-MM-DD');
    const scope = /** @type {Scope} */ (JSON.parse(fs.readFileSync(SCOPE, 'utf8')));
    db = await connect(dbUrl);

    if (mode === 'files') {
      if (live && !env.RESET_OWNER_GO) throw new Error('the owner has not given his go: RESET_OWNER_GO is not set');
      console.log(`${await emptyFiles(db, apiUrl, String(env.RESET_SECRET_KEY))} files removed; the stores are empty`);
    } else {
      const emails = String(env.RESET_KEEP_EMAILS ?? '').split(',');
      if (mode === 'preview') {
        await db.query('begin isolation level repeatable read read only');
        const p = await preview(db, scope, emails);
        await db.query('rollback');
        console.log(inWords(p).join('\n'));
        console.log(`\nNothing was changed. To go ahead today, on exactly this content: ${p.code}`);
      } else {
        // the backup first: everything about it is checked before the database is touched
        const store = storeFrom(env);
        const stamp = (await stamps(store)).at(-1);
        if (!stamp) throw new Error('there is no backup: nothing is wiped without one');
        const taken = await inPrivate(async (dir) =>
          openBackup(store, stamp, String(env.BACKUP_PASSPHRASE ?? ''), dir),
        );
        const drill = await store.get(`${PREFIX}${stamp}.drill.json`).then(
          (b) => JSON.parse(b.toString('utf8')),
          () => null,
        );
        await db.query('begin');
        await db.query(`set local lock_timeout = '30s'`);
        // nobody writes while it runs; a reader waits or sees the old state
        const tables = [...fates(scope).keys()];
        const there = await appTables(db);
        await db.query(
          `lock table ${tables
            .filter((t) => there.includes(t))
            .map(q)
            .join(', ')} in exclusive mode`,
        );
        const bad = backupProblem({
          takenAt: Date.parse(taken.manifest.at),
          now: Date.now(),
          sealed: taken.sealed,
          drill,
          then: taken.manifest.tables,
          today: await fingerprints(
            db,
            there.filter((t) => !scope.not_ours.includes(t)),
          ),
          moving: scope.changes_by_itself,
        });
        if (bad) throw new Error(`nothing was wiped: ${bad}`);
        const p = await preview(db, scope, emails);
        const no = unconfirmed({ live, code: p.code, argument: option('--confirm'), ownerGo: env.RESET_OWNER_GO });
        if (no) throw new Error(no);
        await apply(db, scope, p, goLiveOn);
        await db.query('commit');
        const rows = p.groups.flatMap((g) => g.tables).reduce((a, t) => a + t.go, 0);
        console.log(
          `reset done on backup ${stamp}: ${rows} rows and ${p.signIns} sign-ins removed, the set-up is unchanged`,
        );
        const files = await emptyFiles(db, apiUrl, String(env.RESET_SECRET_KEY));
        console.log(`${files} files removed; the stores are empty`);
      }
    }
  } catch (e) {
    await db?.query('rollback').catch(() => {});
    console.error(`::error title=Reset::${e instanceof Error ? e.message.replaceAll('\n', ' · ') : String(e)}`);
    process.exitCode = 1;
  } finally {
    await db?.end();
  }
}
