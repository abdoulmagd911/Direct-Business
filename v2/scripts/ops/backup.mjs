#!/usr/bin/env node
// @ts-check
// Takes one backup of the app (V560): the whole database of the app, who may sign in, and every uploaded file, all of
// one moment; sealed with a passphrase; put in a storage outside the app; read back and compared before it counts.
//
//   node scripts/ops/backup.mjs            take one, then let old ones go
//   node scripts/ops/backup.mjs --list     the backups in the store
//
// It only reads the app. It needs, from the environment (never from a file here, never from the command line):
//   BACKUP_DB_URL (or SUPABASE_PROD_DB_URL)   the database
//   BACKUP_API_URL, SUPABASE_SECRET_KEY       the file store
//   BACKUP_PASSPHRASE                         what seals it: without it no backup can ever be opened
//   BACKUP_S3_ENDPOINT, _BUCKET, _KEY_ID, _SECRET (and _REGION when the address names none), or BACKUP_FOLDER for a
//                                             rehearsal on this machine
// and Docker, for the pg_dump of the server's own version. This repository and its run logs are public: the log says
// how many tables and files, never a name, an address or a row, and nothing is kept as a build artifact.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import {
  appSchemas,
  appTables,
  AUTH_TABLES,
  connect,
  differences,
  fingerprints,
  isLive,
  jsonRows,
  majorVersion,
  pgTool,
  sequences,
  structure,
} from './database.mjs';
import { seal, unseal, weakPassphrase } from './seal.mjs';
import { expired, PREFIX, sha256, stamps, storeFrom } from './store.mjs';
import { errorCode, inLog, Said, toolSaid } from './said.mjs';

/** The app's own file stores. A bucket of another project in the same Supabase account is left alone. */
export const BUCKETS = ['files', 'images'];
const KEEP = { daily: 30, monthly: 12 };

/**
 * @typedef {{ bucket: string, name: string, mime: string, size: number, sha256: string }} StoredFile
 * @typedef {{ stamp: string, at: string, format: 1, major: string, migration: string, schemas: string[],
 *   tables: Record<string, import('./database.mjs').Print>, auth: Record<string, number>,
 *   structure: Record<string, import('./database.mjs').Print>,
 *   sequences: Record<string, number>, files: StoredFile[] }} Manifest
 */

/** A private folder that is always removed. @template T @param {(dir: string) => Promise<T>} work @returns {Promise<T>} */
export async function inPrivate(work) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-ops-'));
  try {
    return await work(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** @param {string} url @param {string} key */
export const fileApi = (url, key) =>
  createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage;

/** @param {string[]} args */
function tar(args) {
  const r = spawnSync('tar', args, { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw toolSaid('tar', r);
}

/** Fetches a backup, proves it is the one that was stored, and opens it into `dir`.
 * @param {import('./store.mjs').Store} store @param {string} stamp @param {string} passphrase @param {string} dir
 * @returns {Promise<{ manifest: Manifest, sealed: string }>} */
export async function openBackup(store, stamp, passphrase, dir) {
  const note = JSON.parse((await store.get(`${PREFIX}${stamp}.json`)).toString('utf8'));
  const body = await store.get(`${PREFIX}${stamp}.tar.gpg`);
  if (sha256(body) !== note.sha256) throw new Said(`the backup ${stamp} is not the file that was stored`);
  const sealed = path.join(dir, 'backup.tar.gpg');
  const open = path.join(dir, 'open');
  fs.writeFileSync(sealed, body, { mode: 0o600 });
  unseal(sealed, path.join(dir, 'backup.tar'), passphrase);
  fs.mkdirSync(open, { mode: 0o700 });
  tar(['-xf', path.join(dir, 'backup.tar'), '-C', open]);
  fs.rmSync(sealed);
  fs.rmSync(path.join(dir, 'backup.tar'));
  const manifest = /** @type {Manifest} */ (JSON.parse(fs.readFileSync(path.join(open, 'manifest.json'), 'utf8')));
  if (manifest.stamp !== stamp) throw new Said(`the backup ${stamp} says it is ${manifest.stamp}`);
  for (const f of manifest.files) {
    if (sha256(fs.readFileSync(path.join(open, 'files', f.sha256))) !== f.sha256)
      throw new Said('a file in the backup is damaged');
  }
  return { manifest, sealed: note.sha256 };
}

/** @param {{ dbUrl: string, apiUrl: string, secretKey: string, passphrase: string, store: import('./store.mjs').Store,
 *   say?: (s: string) => void }} o @returns {Promise<Manifest>} */
export async function takeBackup({ dbUrl, apiUrl, secretKey, passphrase, store, say = console.log }) {
  const weak = weakPassphrase(passphrase);
  if (weak) throw new Said(weak);
  if (isLive(dbUrl) !== isLive(apiUrl)) throw new Said('the database and the file store are not of the same project');
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  return inPrivate(async (dir) => {
    const inside = path.join(dir, 'in');
    fs.mkdirSync(path.join(inside, 'files'), { recursive: true, mode: 0o700 });
    const db = await connect(dbUrl);
    try {
      // one moment for everything: the counts, the dump and the list of files read the same snapshot
      await db.query('begin isolation level repeatable read read only');
      const snapshot = (await db.query('select pg_catalog.pg_export_snapshot() as s')).rows[0].s;
      const schemas = await appSchemas(db);
      if (!schemas.includes('core')) throw new Said('this database is not the app: it has no core schema');
      const major = await majorVersion(db);
      const tables = await fingerprints(db, await appTables(db));
      /** @type {Record<string, unknown[]>} */
      const auth = {};
      for (const t of AUTH_TABLES) auth[t] = await jsonRows(db, t);
      const extras = {
        extensions: (
          await db.query(`select e.extname as name, n.nspname as schema from pg_catalog.pg_extension e
            join pg_catalog.pg_namespace n on n.oid = e.extnamespace where e.extname <> 'plpgsql' order by 1`)
        ).rows,
        schedules: (await db.query('select jobname, schedule, command, active from cron.job order by jobname')).rows,
        buckets: (
          await db.query(
            'select id, name, public, file_size_limit, allowed_mime_types from storage.buckets where id = any ($1) order by id',
            [BUCKETS],
          )
        ).rows,
        live: (
          await db.query(
            `select schemaname, tablename from pg_catalog.pg_publication_tables
             where pubname = 'supabase_realtime' and schemaname = any ($1) order by 1, 2`,
            [schemas],
          )
        ).rows,
        policies: (
          await db.query(`select policyname, permissive, roles::text[] as roles, cmd, qual, with_check
            from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' order by 1`)
        ).rows,
      };
      const shape = await structure(db);
      const counters = await sequences(db);
      const listed = (
        await db.query(
          `select bucket_id as bucket, name, coalesce(metadata ->> 'mimetype', 'application/octet-stream') as mime
           from storage.objects where bucket_id = any ($1) order by 1, 2`,
          [BUCKETS],
        )
      ).rows;
      pgTool('pg_dump', dbUrl, major, inside, [
        ...['--format=custom', '--file=/work/app.dump', `--snapshot=${snapshot}`, '--no-sync'],
        ...schemas.flatMap((s) => ['--schema', s]),
      ]);
      const migration = (await db.query('select max(version) as v from supabase_migrations.schema_migrations')).rows[0]
        .v;
      await db.query('rollback');

      /** @type {StoredFile[]} */
      const files = [];
      const api = fileApi(apiUrl, secretKey);
      for (const f of listed) {
        const got = await api.from(f.bucket).download(f.name);
        if (got.error) throw new Said(`a stored file could not be read (${errorCode(got.error)})`);
        const body = Buffer.from(await got.data.arrayBuffer());
        const hash = sha256(body);
        fs.writeFileSync(path.join(inside, 'files', hash), body, { mode: 0o600 });
        files.push({ ...f, size: body.length, sha256: hash });
      }
      /** @type {Manifest} */
      const manifest = {
        ...{ stamp, at: now.toISOString(), format: 1, major, migration, schemas, tables },
        ...{ auth: Object.fromEntries(AUTH_TABLES.map((t) => [t, auth[t]?.length ?? 0])), structure: shape },
        ...{ sequences: counters, files },
      };
      fs.writeFileSync(path.join(inside, 'auth.json'), JSON.stringify(auth), { mode: 0o600 });
      fs.writeFileSync(path.join(inside, 'extras.json'), JSON.stringify(extras));
      fs.writeFileSync(path.join(inside, 'manifest.json'), JSON.stringify(manifest));

      const plain = path.join(dir, 'backup.tar');
      const sealed = path.join(dir, 'backup.tar.gpg');
      tar(['-cf', plain, '-C', inside, '.']);
      seal(plain, sealed, passphrase);
      fs.rmSync(plain);
      const body = fs.readFileSync(sealed);
      await store.put(`${PREFIX}${stamp}.tar.gpg`, body);
      await store.put(
        `${PREFIX}${stamp}.json`,
        Buffer.from(JSON.stringify({ stamp, sha256: sha256(body), size: body.length, migration })),
      );
      const check = path.join(dir, 'check');
      fs.mkdirSync(check);
      const back = await openBackup(store, stamp, passphrase, check);
      const off = differences(tables, back.manifest.tables);
      if (off.length) throw new Said('the backup read back is not the one taken');
      say(
        `backup ${stamp}: ${Object.keys(tables).length} tables, ${files.length} files, ` +
          `${(body.length / 1048576).toFixed(1)} MB sealed, stored in ${store.name}, read back and opened`,
      );
      return manifest;
    } finally {
      await db.end();
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const env = process.env;
    const dbUrl = env.BACKUP_DB_URL || env.SUPABASE_PROD_DB_URL || '';
    const store = storeFrom({ ...env, BACKUP_DB_URL: dbUrl });
    if (process.argv.includes('--list')) {
      for (const s of await stamps(store)) console.log(s);
    } else {
      const missing = Object.entries({
        BACKUP_DB_URL: dbUrl,
        BACKUP_API_URL: env.BACKUP_API_URL,
        SUPABASE_SECRET_KEY: env.SUPABASE_SECRET_KEY,
      }).filter(([, v]) => !v);
      if (missing.length) throw new Said(`not set: ${missing.map(([k]) => k).join(', ')}`);
      await takeBackup({
        ...{ dbUrl, apiUrl: String(env.BACKUP_API_URL), secretKey: String(env.SUPABASE_SECRET_KEY) },
        ...{ passphrase: env.BACKUP_PASSPHRASE ?? '', store },
      });
      const old = expired(await stamps(store), KEEP);
      for (const s of old) {
        for (const k of await store.list(`${PREFIX}${s}`)) await store.remove(k);
      }
      if (old.length)
        console.log(
          `${old.length} old backup(s) let go: the last ${KEEP.daily} and one a month for ${KEEP.monthly} months are kept`,
        );
    }
  } catch (e) {
    console.error(`::error title=Backup failed::${inLog(e)}`);
    process.exit(1);
  }
}
