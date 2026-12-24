#!/usr/bin/env node
// @ts-check
// Brings a backup back into an EMPTY database and proves it (V561): every table, row for row, every rule of the app,
// everyone's sign-in and every file are compared with what the backup recorded. It never writes over a database that
// holds the app, and never into the live project (a backup is never restored over live).
//
//   node scripts/ops/restore.mjs                   the newest backup into RESTORE_DB_URL / RESTORE_API_URL
//   node scripts/ops/restore.mjs --backup <stamp>  that one
//   node scripts/ops/restore.mjs --drill           and write in the store that this backup was restored and compared:
//                                                  the go-live reset asks for that line (V562)
// It needs RESTORE_DB_URL, RESTORE_API_URL and RESTORE_SECRET_KEY (an empty Supabase project or the local stack), the
// store and BACKUP_PASSPHRASE as scripts/ops/backup.mjs. In a real loss, a new Supabase project is the target:
// RESTORE_INTO names its ref, so nothing is written to a project nobody named.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileApi, inPrivate, openBackup } from './backup.mjs';
import {
  appSchemas,
  appTables,
  connect,
  differences,
  fingerprints,
  isLive,
  isLocal,
  jsonRows,
  pgTool,
  q,
  sequences,
  structure,
} from './database.mjs';
import { PREFIX, sha256, stamps, storeFrom } from './store.mjs';
import { errorCode, inLog, Said } from './said.mjs';

/** Why this target is refused, or null. @param {string} dbUrl @param {string} apiUrl @param {string} [into]
 * @returns {string | null} */
export function refusedTarget(dbUrl, apiUrl, into) {
  if (isLive(dbUrl) || isLive(apiUrl)) return 'a backup is never restored over the live project';
  if (isLocal(dbUrl) && isLocal(apiUrl)) return null;
  if (!into || !dbUrl.includes(into) || !apiUrl.includes(into))
    return 'RESTORE_INTO must name the new project the backup goes into';
  return null;
}

/** @param {string} s */
const lit = (s) => `'${s.replaceAll("'", "''")}'`;
/** @param {string} s */
const id = (s) => `"${s.replaceAll('"', '""')}"`;

/** @param {{ dbUrl: string, apiUrl: string, secretKey: string, passphrase: string, store: import('./store.mjs').Store,
 *   stamp?: string, into?: string, say?: (s: string) => void }} o
 * @returns {Promise<{ manifest: import('./backup.mjs').Manifest, sealed: string }>} */
export async function restore({ dbUrl, apiUrl, secretKey, passphrase, store, stamp, into, say = console.log }) {
  const refused = refusedTarget(dbUrl, apiUrl, into);
  if (refused) throw new Said(refused);
  const which = stamp ?? (await stamps(store)).at(-1);
  if (!which) throw new Said('there is no backup in the store');
  return inPrivate(async (dir) => {
    const { manifest, sealed } = await openBackup(store, which, passphrase, dir);
    const open = path.join(dir, 'open');
    const read = (/** @type {string} */ f) => JSON.parse(fs.readFileSync(path.join(open, f), 'utf8'));
    const auth = /** @type {Record<string, Record<string, unknown>[]>} */ (read('auth.json'));
    const extras = read('extras.json');
    const db = await connect(dbUrl);
    try {
      const there = await appSchemas(db);
      const users = (await db.query('select count(*)::int as n from auth.users')).rows[0].n;
      if (there.length || users) throw new Said('the target is not empty: a restore goes into an empty project only');

      for (const e of extras.extensions) {
        const known = await db.query('select 1 from pg_catalog.pg_available_extensions where name = $1', [e.name]);
        if (!known.rowCount) throw new Said(`the target has no extension ${e.name}`);
        const place = e.schema === 'pg_catalog' ? '' : ` with schema ${id(e.schema)}`;
        await db.query(`create extension if not exists ${id(e.name)}${place}`);
      }
      // sign-ins first: the app's rows point at them
      for (const [t, rows] of Object.entries(auth)) {
        const cols = (
          await db.query(
            `select attname from pg_catalog.pg_attribute
             where attrelid = $1::pg_catalog.regclass and attnum > 0 and not attisdropped and attgenerated = ''`,
            [t],
          )
        ).rows.map((r) => r.attname);
        const have = cols.filter((c) => rows.some((r) => c in r));
        if (!have.length) continue;
        const list = have.map(id).join(', ');
        await db.query(
          `insert into ${q(t)} (${list}) select ${list} from pg_catalog.jsonb_populate_recordset(null::${q(t)}, $1::jsonb)`,
          [JSON.stringify(rows)],
        );
      }
      // the app: its tables, rows, functions, rules and rights
      const toc = pgTool('pg_restore', dbUrl, manifest.major, open, ['--list', '/work/app.dump'])
        .split('\n')
        .filter((l) => !/ SCHEMA - public | (COMMENT|ACL) - SCHEMA public /.test(l));
      fs.writeFileSync(path.join(open, 'toc'), toc.join('\n'));
      pgTool('pg_restore', dbUrl, manifest.major, open, [
        ...['--exit-on-error', '--no-owner', '--use-list=/work/toc', '--dbname=postgres', '/work/app.dump'],
      ]);
      // what lives in Supabase's own schemas but belongs to the app
      for (const b of extras.buckets) {
        await db.query(
          `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ($1, $2, $3, $4, $5)
           on conflict (id) do nothing`,
          [b.id, b.name, b.public, b.file_size_limit, b.allowed_mime_types],
        );
      }
      for (const p of extras.policies) {
        await db.query(
          `create policy ${id(p.policyname)} on storage.objects as ${p.permissive === 'RESTRICTIVE' ? 'restrictive' : 'permissive'}
           for ${p.cmd} to ${p.roles.map(id).join(', ')}${p.qual ? ` using (${p.qual})` : ''}${p.with_check ? ` with check (${p.with_check})` : ''}`,
        );
      }

      // the tables whose new rows reach an open screen by themselves
      if (extras.live.length) {
        const there = await db.query(`select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime'`);
        if (!there.rowCount) await db.query('create publication supabase_realtime');
        for (const l of extras.live)
          await db.query(`alter publication supabase_realtime add table ${id(l.schemaname)}.${id(l.tablename)}`);
      }

      const api = fileApi(apiUrl, secretKey);
      for (const f of manifest.files) {
        const body = fs.readFileSync(path.join(open, 'files', f.sha256));
        const put = await api.from(f.bucket).upload(f.name, body, { contentType: f.mime });
        if (put.error) throw new Said(`a file could not be put back (${errorCode(put.error)})`);
      }

      // the proof, before the schedules start writing
      const off = differences(manifest.tables, await fingerprints(db, await appTables(db)));
      for (const [t, rows] of Object.entries(auth)) {
        const back = /** @type {Record<string, unknown>[]} */ (await jsonRows(db, t));
        const same = (/** @type {Record<string, unknown>} */ r) =>
          JSON.stringify(
            Object.keys(rows[0] ?? {})
              .sort()
              .map((k) => r[k] ?? null),
          );
        if (JSON.stringify(rows.map(same)) !== JSON.stringify(back.map(same))) off.push(`${t}: the sign-ins differ`);
      }
      const counters = await sequences(db);
      for (const [s, n] of Object.entries(manifest.sequences)) if ((counters[s] ?? -1) < n) off.push(`${s}: behind`);
      for (const f of manifest.files) {
        const got = await api.from(f.bucket).download(f.name);
        const ok = !got.error && sha256(Buffer.from(await got.data.arrayBuffer())) === f.sha256;
        if (!ok) off.push('a stored file differs');
      }
      for (const s of extras.schedules) {
        await db.query(`select cron.schedule(${lit(s.jobname)}, ${lit(s.schedule)}, ${lit(s.command)})`);
        if (!s.active)
          await db.query(
            `select cron.alter_job(jobid, active := false) from cron.job where jobname = ${lit(s.jobname)}`,
          );
      }
      off.push(...differences(manifest.structure, await structure(db)).map((d) => `structure, ${d}`));
      if (off.length)
        throw new Said(`the restore differs from the backup in ${off.length} place(s): ${off.join(' · ')}`);
      say(
        `restore of ${which}: ${Object.keys(manifest.tables).length} tables, ${Object.values(manifest.auth)[0]} sign-ins and ` +
          `${manifest.files.length} files are the same as the backup, and so are the app's functions, rules and rights`,
      );
      return { manifest, sealed };
    } finally {
      await db.end();
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const env = process.env;
    const missing = ['RESTORE_DB_URL', 'RESTORE_API_URL', 'RESTORE_SECRET_KEY', 'BACKUP_PASSPHRASE'].filter(
      (n) => !env[n],
    );
    if (missing.length) throw new Said(`not set: ${missing.join(', ')}`);
    const i = process.argv.indexOf('--backup');
    const store = storeFrom(env);
    const { manifest, sealed } = await restore({
      ...{ dbUrl: String(env.RESTORE_DB_URL), apiUrl: String(env.RESTORE_API_URL), store },
      ...{ secretKey: String(env.RESTORE_SECRET_KEY), passphrase: String(env.BACKUP_PASSPHRASE) },
      ...{ into: env.RESTORE_INTO, stamp: i > 0 ? process.argv[i + 1] : undefined },
    });
    if (process.argv.includes('--drill')) {
      const line = { stamp: manifest.stamp, sha256: sealed, restored_at: new Date().toISOString() };
      await store.put(`${PREFIX}${manifest.stamp}.drill.json`, Buffer.from(JSON.stringify(line)));
      console.log('written in the store: this backup has been restored and compared');
    }
  } catch (e) {
    console.error(`::error title=Restore failed::${inLog(e)}`);
    process.exit(1);
  }
}
