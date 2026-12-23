#!/usr/bin/env node
// @ts-check
// The rehearsal on this machine (V562): the newest backup into an empty copy, every refusal of the reset, then the
// reset itself and its counts. It writes nothing but the copy.
//
//   node scripts/ops/rehearse.mjs <result.json>    writes the counts there, or, when the file is there, compares them
//
// It needs what restore.mjs and reset.mjs need, with an EMPTY local stack as the target (RESTORE_DB_URL is also the
// database that is reset). Run it twice, each time on an emptied copy, to see the same counts twice.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appTables, connect, fingerprints, isLocal } from './database.mjs';

const OPS = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;
const url = String(env.RESTORE_DB_URL);
const out = process.argv[2];
/** @param {string} why @returns {never} */
const stop = (why) => {
  console.error(`rehearsal: ${why}`);
  process.exit(1);
};
if (!out) stop('name the file the counts go into');
if (!isLocal(url) || env.RESET_DB_URL !== url) stop('it runs on a copy on this machine only');

/** @param {string} script @param {string[]} args @param {Record<string, string>} [more] */
function ops(script, args, more = {}) {
  const r = spawnSync('node', [path.join(OPS, script), ...args], { env: { ...env, ...more }, encoding: 'utf8' });
  return { ok: r.status === 0, text: `${r.stdout}${r.stderr}`.trim() };
}
/** @param {string} script @param {string[]} args @returns {string} */
const must = (script, args) => {
  const r = ops(script, args);
  if (!r.ok) stop(r.text);
  return r.text;
};
/** @param {string} what @param {RegExp} why @param {string[]} args @param {Record<string, string>} [more] */
const refused = (what, why, args, more) => {
  const r = ops('reset.mjs', args, more);
  if (r.ok || !why.test(r.text)) stop(`${what} was not refused as it should be:\n${r.text}`);
  console.log(`  refused, as it must be: ${what}`);
};
/** @param {(db: import('pg').Client) => Promise<any>} work */
const within = async (work) => {
  const db = await connect(url);
  try {
    return await work(db);
  } finally {
    await db.end();
  }
};

/** Changes one client past the app's own triggers, and back. @param {number} by */
const nudge = (by) =>
  within((db) =>
    db.query(`set session_replication_role = replica; update partner.partner set version = version + (${by})
      where id = (select id from partner.partner order by id limit 1)`),
  );

console.log(must('restore.mjs', ['--drill']));
const before = await within(async (db) => fingerprints(db, await appTables(db)));
const code = (/** @type {string} */ text) =>
  /RESET-\d{8}-[0-9A-F]{10}/.exec(text)?.[0] ?? stop('no code in the preview');

const first = must('reset.mjs', ['preview']);
const other = undrilled();
refused('a backup nobody has restored', /has not been restored and compared yet/, ['run', '--confirm', code(first)], {
  BACKUP_FOLDER: other,
});
fs.rmSync(other, { recursive: true });
refused('no confirmation', /without --confirm/, ['run']);
refused('the code of another day or content', /another preview/, ['run', '--confirm', 'RESET-20260101-0000000000']);
refused('no account to keep', /names no account/, ['preview'], { RESET_KEEP_EMAILS: '' });
refused('an account that is not there', /is not in the app/, ['preview'], { RESET_KEEP_EMAILS: 'nobody@example.test' });
refused('only a member to keep', /no account to keep is an admin/, ['preview'], {
  RESET_KEEP_EMAILS: 'fixture.member1@example.test',
});
refused('the test account to keep', /TEST account/, ['preview'], {
  RESET_KEEP_EMAILS: 'fixture.test-account@example.test',
});
await nudge(+1);
refused('a change since the backup', /changed since the backup was taken: partner\.partner/, [
  'run',
  '--confirm',
  code(must('reset.mjs', ['preview'])),
]);
await nudge(-1);
const after = await within(async (db) => fingerprints(db, await appTables(db)));
const moved = Object.keys(before).filter(
  (t) => before[t]?.md5 !== after[t]?.md5 && !/^(audit|notify)\.|core\.(reminder|person_last_seen)/.test(t),
);
if (moved.length) stop(`a refusal changed something: ${moved.join(', ')}`);
console.log('  after every refusal the copy is as it was');

console.log(
  must('reset.mjs', ['run', '--go-live-on', '2027-01-03', '--confirm', code(must('reset.mjs', ['preview']))]),
);
const counts = await within(async (db) => {
  const prints = await fingerprints(db, await appTables(db));
  const n = async (/** @type {string} */ sql) => (await db.query(sql)).rows[0].n;
  return {
    ...Object.fromEntries(Object.entries(prints).map(([t, p]) => [t, p.rows])),
    'sign-ins': await n('select count(*)::int as n from auth.users'),
    'open sessions': await n('select count(*)::int as n from auth.sessions'),
    'stored files': await n(`select count(*)::int as n from storage.objects`),
    'people named TEST': await n(`select count(*)::int as n from core.person where full_name_en ~* '^\\s*test\\M'`),
  };
});
const again = must('reset.mjs', ['preview']);
console.log(
  `  a second preview finds ${/Clients and suppliers: (\d+)/.exec(again)?.[1]} clients and suppliers to wipe`,
);
if (fs.existsSync(String(out))) {
  const earlier = JSON.parse(fs.readFileSync(String(out), 'utf8'));
  const off = Object.keys({ ...earlier, ...counts }).filter((k) => earlier[k] !== /** @type {any} */ (counts)[k]);
  if (off.length)
    stop(
      `the two rehearsals differ: ${off.map((k) => `${k} ${earlier[k]} / ${/** @type {any} */ (counts)[k]}`).join(' · ')}`,
    );
  console.log(`the two rehearsals end with the same counts, in all ${Object.keys(counts).length}`);
} else {
  fs.writeFileSync(String(out), JSON.stringify(counts, null, 1));
  console.log(`counts written: ${Object.keys(counts).length}`);
}

/** The store as it was before anybody restored the backup. */
function undrilled() {
  const dir = fs.mkdtempSync('/tmp/undrilled-');
  fs.cpSync(String(env.BACKUP_FOLDER), dir, { recursive: true, filter: (f) => !f.endsWith('.drill.json') });
  return dir;
}
