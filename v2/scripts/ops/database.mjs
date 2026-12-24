// @ts-check
// What the backup, the restore and the reset share about a database (V560): where it is, what is in it, and one
// fingerprint per table, so two databases can be compared to the row without printing a row.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';
import { toolSaid } from './said.mjs';

/** The live project (GO-LIVE-RUNBOOK §2). An address, not a secret. */
export const LIVE_REF = 'kimadjvaxgiqzjaukuqg';
const LOCAL = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/** @param {string | undefined} url @returns {boolean} */
export function isLocal(url) {
  try {
    return LOCAL.has(new URL(String(url)).hostname);
  } catch {
    return false;
  }
}

/** Whether an address (database or API) is the live project's. @param {string | undefined} url */
export const isLive = (url) => String(url ?? '').includes(LIVE_REF);

/** Supabase's own schemas: rebuilt by Supabase, never dumped whole. Everything else is the app's. */
const PLATFORM =
  /^(pg_.*|information_schema|auth|storage|realtime|_realtime|_analytics|_supavisor|extensions|graphql|graphql_public|vault|pgbouncer|pgsodium|pgsodium_masks|supabase_functions|cron|net)$/;

/** The sign-in rows a backup keeps: who may sign in and their password (hashed). Open sessions are not kept. */
export const AUTH_TABLES = ['auth.users', 'auth.identities'];

/** @param {string} url @returns {Promise<pg.Client>} */
export async function connect(url) {
  const client = new pg.Client({
    connectionString: url,
    // the pooler's certificate is signed by Supabase's own authority: the line is encrypted, as psql's "require" is
    ssl: isLocal(url) ? false : { rejectUnauthorized: false },
    application_name: 'v2-ops',
  });
  await client.connect();
  // one way of writing a value as text, so the same row has the same fingerprint anywhere
  await client.query(`set timezone = 'UTC'; set datestyle = 'ISO, YMD'; set intervalstyle = 'postgres';
    set extra_float_digits = 1; set bytea_output = 'hex'; set statement_timeout = 0;
    set idle_in_transaction_session_timeout = 0; set search_path = ''`);
  return client;
}

/** @param {pg.Client} db @returns {Promise<string[]>} the app's schemas; public only when something is in it */
export async function appSchemas(db) {
  const { rows } = await db.query(
    `select n.nspname, (select count(*)::int from pg_catalog.pg_class c where c.relnamespace = n.oid) as n
     from pg_catalog.pg_namespace n order by 1`,
  );
  return rows.filter((r) => !PLATFORM.test(r.nspname) && (r.nspname !== 'public' || r.n > 0)).map((r) => r.nspname);
}

/** @param {pg.Client} db @returns {Promise<string[]>} every table of the app, `schema.table` */
export async function appTables(db) {
  const schemas = await appSchemas(db);
  const { rows } = await db.query(
    `select n.nspname || '.' || c.relname as t from pg_catalog.pg_class c
     join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and n.nspname = any ($1) order by 1`,
    [schemas],
  );
  return rows.map((r) => r.t);
}

/** `schema.table` as SQL. @param {string} t */
export const q = (t) =>
  t
    .split('.')
    .map((p) => `"${p.replaceAll('"', '""')}"`)
    .join('.');

/** @typedef {{ rows: number, md5: string }} Print */

/** Rows and content of one table, whatever order they lie in. @param {pg.Client} db @param {string} t @returns {Promise<Print>} */
export async function fingerprint(db, t) {
  const { rows } = await db.query(
    `select count(*)::int as rows,
            pg_catalog.md5(coalesce(string_agg(h, '' order by h collate "C"), '')) as md5
     from (select pg_catalog.md5(x::text) as h from ${q(t)} x) s`,
  );
  return rows[0];
}

/** @param {pg.Client} db @param {string[]} tables @returns {Promise<Record<string, Print>>} */
export async function fingerprints(db, tables) {
  /** @type {Record<string, Print>} */
  const out = {};
  for (const t of tables) out[t] = await fingerprint(db, t);
  return out;
}

/** The sign-in rows as JSON: read by name on the way back, so a newer Supabase with more columns still takes them.
 * @param {pg.Client} db @param {string} t @returns {Promise<unknown[]>} */
export async function jsonRows(db, t) {
  const { rows } = await db.query(`select pg_catalog.to_jsonb(x) as r from ${q(t)} x order by x.id::text`);
  return rows.map((r) => r.r);
}

/** What the app is made of besides its rows: functions, rules, triggers, constraints, indexes, columns, rights.
 * @param {pg.Client} db @returns {Promise<Record<string, Print>>} */
export async function structure(db) {
  const schemas = await appSchemas(db);
  const mine = `n.nspname = any ($1)`;
  /** @type {Record<string, string>} */
  const kinds = {
    functions: `select pg_catalog.pg_get_functiondef(p.oid) from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace where ${mine} and p.prokind in ('f', 'p')`,
    policies: `select pg_catalog.concat_ws('|', schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check)
      from pg_catalog.pg_policies where schemaname = any ($1) or (schemaname = 'storage' and tablename = 'objects')`,
    triggers: `select pg_catalog.pg_get_triggerdef(t.oid) || t.tgenabled::text from pg_catalog.pg_trigger t
      join pg_catalog.pg_class c on c.oid = t.tgrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where ${mine} and not t.tgisinternal`,
    constraints: `select k.conrelid::pg_catalog.regclass::text || ' ' || k.conname || ' ' || pg_catalog.pg_get_constraintdef(k.oid)
      from pg_catalog.pg_constraint k join pg_catalog.pg_namespace n on n.oid = k.connamespace where ${mine}`,
    indexes: `select indexdef from pg_catalog.pg_indexes where schemaname = any ($1)`,
    columns: `select pg_catalog.concat_ws('|', table_schema, table_name, column_name, data_type, udt_name, is_nullable, column_default)
      from information_schema.columns where table_schema = any ($1)`,
    row_rules_on: `select c.oid::pg_catalog.regclass::text || c.relrowsecurity::text || c.relforcerowsecurity::text
      from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where ${mine} and c.relkind = 'r'`,
    rights: `select pg_catalog.concat_ws('|', o.what, a.grantee::pg_catalog.regrole::text, a.privilege_type) from (
        select c.oid::pg_catalog.regclass::text as what, coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner)) as acl
          from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
          where ${mine} and c.relkind in ('r', 'v')
        union all select p.oid::pg_catalog.regprocedure::text, coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
          from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace where ${mine}
        union all select n.nspname, coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))
          from pg_catalog.pg_namespace n where ${mine} and n.nspname <> 'public') o, pg_catalog.aclexplode(o.acl) a`,
    schedules: `select pg_catalog.concat_ws('|', jobname, schedule, command, active::text) from cron.job`,
    live_notices: `select pg_catalog.concat_ws('|', schemaname, tablename) from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = any ($1)`,
    file_stores: `select pg_catalog.concat_ws('|', id, public::text, file_size_limit::text, allowed_mime_types::text)
      from storage.buckets where id = any (array['files', 'images']) and $1::text[] is not null`,
  };
  // brackets are left out: Postgres writes a restored condition with fewer of them, and means the same
  /** @type {Record<string, Print>} */
  const out = {};
  for (const [kind, sql] of Object.entries(kinds)) {
    const { rows } = await db.query(
      `select count(*)::int as rows, pg_catalog.md5(coalesce(string_agg(d, E'\\n' order by d collate "C"), '')) as md5
       from (select pg_catalog.translate(r.d, '()', '') as d from (${sql}) r(d)) s`,
      sql.includes('$1') ? [schemas] : [],
    );
    out[kind] = rows[0];
  }
  return out;
}

/** Where each automatic number of the app stands. It moves outside any snapshot, so a copy is right when it is not behind.
 * @param {pg.Client} db @returns {Promise<Record<string, number>>} */
export async function sequences(db) {
  const { rows } = await db.query(
    `select schemaname || '.' || sequencename as s, coalesce(last_value, 0)::text as n from pg_catalog.pg_sequences
     where schemaname = any ($1) order by 1`,
    [await appSchemas(db)],
  );
  return Object.fromEntries(rows.map((r) => [r.s, Number(r.n)]));
}

/** What differs between two sets of fingerprints, by name. @param {Record<string, Print>} a @param {Record<string, Print>} b
 * @returns {string[]} */
export function differences(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .sort()
    .filter((k) => a[k]?.rows !== b[k]?.rows || a[k]?.md5 !== b[k]?.md5)
    .map(
      (k) =>
        `${k}: ${a[k]?.rows ?? 'absent'} against ${b[k]?.rows ?? 'absent'}${a[k]?.rows === b[k]?.rows ? ', same number but other content' : ''}`,
    );
}

/** pg_dump or pg_restore of the server's own version, from the official Postgres image (Docker). The password travels
 * in the environment, never on the command line. @param {string} tool @param {string} url @param {string} major
 * @param {string} dir a folder both sides see, as /work @param {string[]} args @returns {string} what it printed */
export function pgTool(tool, url, major, dir, args) {
  const u = new URL(url);
  const env = {
    PGHOST: u.hostname.replace(/^\[|\]$/g, ''),
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: u.pathname.slice(1) || 'postgres',
    PGSSLMODE: isLocal(url) ? 'disable' : 'require',
  };
  const r = spawnSync(
    'docker',
    [
      ...['run', '--rm', '--network', 'host', '-v', `${path.resolve(dir)}:/work`],
      ...['--user', `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`],
      ...Object.keys(env).flatMap((k) => ['-e', k]),
      ...[`postgres:${major}-alpine`, tool, ...args],
    ],
    { env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 256 << 20 },
  );
  if (r.error || r.status !== 0) throw toolSaid(tool, r);
  return r.stdout;
}

/** @param {pg.Client} db @returns {Promise<string>} */
export async function majorVersion(db) {
  const { rows } = await db.query('show server_version_num');
  return String(Math.floor(Number(rows[0].server_version_num) / 10000));
}
