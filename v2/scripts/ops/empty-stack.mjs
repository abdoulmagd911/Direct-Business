#!/usr/bin/env node
// @ts-check
// An empty Supabase on this machine for a restore to go into (V561): v2's own config, no migration, no seed.
//
//   node scripts/ops/empty-stack.mjs <new folder>    hands RESTORE_DB_URL, RESTORE_API_URL and RESTORE_SECRET_KEY to
//                                                    the job's next steps (GITHUB_ENV); without one it says where it is
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const V2 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// what a restore needs is the database, Auth and the file store; the data door has no schema to serve yet
const WITHOUT = 'studio,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta,realtime,mailpit,postgrest';

const dir = process.argv[2];
if (!dir || fs.existsSync(dir)) {
  console.error('::error::name a folder that does not exist yet');
  process.exit(1);
}
fs.mkdirSync(path.join(dir, 'supabase'), { recursive: true });
for (const f of ['config.toml', 'templates'])
  fs.cpSync(path.join(V2, 'supabase', f), path.join(dir, 'supabase', f), { recursive: true });
// a name of its own: under the app's name it would open the app's local database again, not an empty one
const config = path.join(dir, 'supabase', 'config.toml');
fs.writeFileSync(config, fs.readFileSync(config, 'utf8').replace(/^project_id = .*$/m, 'project_id = "restore-drill"'));
const bin = process.env.SUPABASE_BIN || 'supabase';
/** @param {string[]} args @returns {string} */
const run = (args) => {
  const r = spawnSync(bin, args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.status !== 0) {
    console.error(
      `::error title=No empty database::supabase ${args[0]}: ${String(r.stderr).trim().split('\n').at(-1)}`,
    );
    process.exit(1);
  }
  return r.stdout;
};
run(['start', '-x', WITHOUT]);
const said = Object.fromEntries(
  [...run(['status', '-o', 'env']).matchAll(/^([A-Z_]+)="?(.*?)"?$/gm)].map((m) => [m[1], m[2]]),
);
const out = { RESTORE_DB_URL: said.DB_URL, RESTORE_API_URL: said.API_URL, RESTORE_SECRET_KEY: said.SECRET_KEY };
if (Object.values(out).some((v) => !v)) {
  console.error('::error title=No empty database::supabase status named no address or key');
  process.exit(1);
}
if (process.env.GITHUB_ENV)
  for (const [k, v] of Object.entries(out)) fs.appendFileSync(process.env.GITHUB_ENV, `${k}=${v}\n`);
console.log(`an empty database is up at ${out.RESTORE_API_URL}`);
