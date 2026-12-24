import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { mainOnly } from '../../../scripts/checks/production-job.mjs';
import { backupProblem, codeOf, fates, scopeProblems, unconfirmed, type Scope } from '../../../scripts/ops/reset.mjs';

// The go-live reset's refusals (V562, V566). Every value is made up. Sabotages: tests/sabotage/backup-and-reset.mjs.
// The reset itself, twice on a copy with its counts compared: scripts/ops/rehearse.mjs.
const scope = JSON.parse(fs.readFileSync('scripts/ops/reset-scope.json', 'utf8')) as Scope;
const workflow = (n: string) => fs.readFileSync(path.join('..', '.github', 'workflows', n), 'utf8');

/** The tables the migrations leave behind, read in order: made, renamed, dropped. */
function tables(): string[] {
  const out = new Set<string>();
  const dir = 'supabase/migrations';
  for (const f of fs.readdirSync(dir).sort()) {
    const sql = fs.readFileSync(path.join(dir, f), 'utf8').replace(/--.*$/gm, '');
    const steps =
      /create table (?:if not exists )?([a-z_]+\.[a-z_0-9]+)|alter table (?:only )?([a-z_]+)\.([a-z_0-9]+) rename to ([a-z_0-9]+)|drop table (?:if exists )?([^;]+);/g;
    for (const m of sql.matchAll(steps)) {
      if (m[1]) out.add(m[1]);
      if (m[2]) {
        out.delete(`${m[2]}.${m[3]}`);
        out.add(`${m[2]}.${m[4]}`);
      }
      for (const t of m[5]?.split(',') ?? []) out.delete(t.replace(/cascade|restrict/, '').trim());
    }
  }
  return [...out].filter((t) => !t.startsWith('pg_temp.'));
}

describe('the go-live reset refuses until everything is right', () => {
  it('has every table of the app in one list: a new table is decided about in reset-scope.json', () => {
    expect(scopeProblems(scope, tables(), [])).toEqual([]);
  });

  it('refuses a table in two lists, one in none, and something kept that needs something wiped', () => {
    const twice = { ...scope, wipe: { ...scope.wipe, again: ['core.setting'] } };
    expect(() => fates(twice)).toThrow(/core\.setting twice/);
    expect(scopeProblems(scope, [...fates(scope).keys(), 'core.newcomer'], [])).toEqual([
      'core.newcomer stands in no list',
    ]);
    const link = { table: 'work.task_template', column: 'x', needed: true, to: 'work.task', toColumn: 'id' };
    expect(scopeProblems(scope, [...fates(scope).keys()], [link])).toHaveLength(1);
  });

  it('gives a code for one day and one content', () => {
    const code = codeOf('20270103', 'a');
    expect(code).toMatch(/^RESET-20270103-[0-9A-F]{10}$/);
    expect(codeOf('20270104', 'a')).not.toBe(code);
    expect(codeOf('20270103', 'b')).not.toBe(code);
  });

  it("takes only the owner's own typing on the live app, never the command's", () => {
    const code = 'RESET-20270103-ABCDEF0123';
    expect(unconfirmed({ live: true, code, argument: code })).toMatch(/owner has not given/);
    expect(unconfirmed({ live: true, code, ownerGo: 'RESET-20270102-ABCDEF0123' })).toMatch(/another preview/);
    expect(unconfirmed({ live: true, code, ownerGo: ` ${code}\n` })).toBeNull();
    expect(unconfirmed({ live: false, code })).toMatch(/--confirm/);
    expect(unconfirmed({ live: false, code, argument: code })).toBeNull();
  });

  it('wants a backup that is fresh, restored once, and of the same content', () => {
    const then = { 'a.b': { md5: '1', rows: 1 }, 'a.log': { md5: '1', rows: 1 } };
    const now = Date.UTC(2027, 0, 3, 9);
    const good = {
      ...{ takenAt: now - 3_600_000, now, sealed: 's', drill: { sha256: 's' } },
      then,
      today: then,
      moving: ['a.log'],
    };
    expect(backupProblem(good)).toBeNull();
    expect(backupProblem({ ...good, takenAt: now - 4 * 3_600_000 })).toMatch(/older than three hours/);
    expect(backupProblem({ ...good, takenAt: Number.NaN })).toMatch(/older than three hours/);
    expect(backupProblem({ ...good, drill: null })).toMatch(/not been restored/);
    expect(backupProblem({ ...good, drill: { sha256: 'other' } })).toMatch(/not been restored/);
    expect(backupProblem({ ...good, today: { ...then, 'a.b': { md5: '2', rows: 1 } } })).toMatch(/a\.b/);
    expect(backupProblem({ ...good, today: { ...then, 'a.log': { md5: '2', rows: 2 } } })).toBeNull();
  });

  it('runs, like the backup, from v2/main in the production environment alone, and leaves nothing on GitHub', () => {
    for (const [file, job] of [
      ['nightly-backup.yml', 'backup'],
      ['go-live-reset.yml', 'reset'],
    ] as const) {
      const text = workflow(file);
      const block = text.slice(text.indexOf(`\n  ${job}:\n`));
      expect(mainOnly(/\n {4}if: (.*)/.exec(block)?.[1] ?? '')).toBe(true);
      expect(block).toMatch(/\n {4}environment: production\n/);
      expect(text).not.toMatch(/upload-artifact|actions\/cache|pull_request|\n\s+cache:/);
    }
    expect(workflow('go-live-reset.yml')).not.toMatch(/schedule:|\n\s+push:/);
  });
});
