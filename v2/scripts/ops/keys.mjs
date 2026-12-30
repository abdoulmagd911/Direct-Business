#!/usr/bin/env node
// @ts-check
// Whether the nightly backup has its keys (V565): none of the storage's = switched off, said and left green; all of
// them = on; some of them = an error that names the missing ones, so a half-entered set never passes for a backup.
//
//   node scripts/ops/keys.mjs    writes on=yes|no to GITHUB_OUTPUT
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STORAGE = ['BACKUP_S3_ENDPOINT', 'BACKUP_S3_BUCKET', 'BACKUP_S3_KEY_ID', 'BACKUP_S3_SECRET', 'BACKUP_PASSPHRASE'];
const ALL = [...STORAGE, 'SUPABASE_SECRET_KEY', 'SUPABASE_DB_PASSWORD'];

/** @param {Record<string, string | undefined>} env @returns {{ on: boolean, missing: string[] }} */
export function keys(env) {
  const missing = ALL.filter((k) => !env[k]?.trim());
  if (STORAGE.every((k) => missing.includes(k))) return { on: false, missing: [] };
  return { on: !missing.length, missing };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { on, missing } = keys(process.env);
  if (missing.length) {
    console.error(`::error title=No backup tonight::not set in the production environment: ${missing.join(', ')}`);
    process.exit(1);
  }
  if (!on)
    console.log(
      '::warning title=The nightly backup is switched off::its storage is not set up yet (GO-LIVE-RUNBOOK §2)',
    );
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `on=${on ? 'yes' : 'no'}\n`);
}
