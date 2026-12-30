import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// V631, V729: the sabotage jobs of the v2 workflow that run as shards side by side leave nothing out and run nothing
// twice. Read from the workflow itself, then planned for real by the runner (--plan runs no sabotage).
// Sabotages: tests/sabotage/sabotage-select.mjs.
const V2 = path.resolve(import.meta.dirname, '../../..');
const workflow = fs.readFileSync(path.join(V2, '..', '.github/workflows/v2.yml'), 'utf8');

/** One job's own lines. */
function job(name: string): string {
  const from = workflow.indexOf(`\n  ${name}:\n`);
  expect(from, `the ${name} job is in the workflow`).toBeGreaterThan(-1);
  const rest = workflow.slice(from + 1);
  const end = rest.slice(1).search(/\n {2}\S/);
  return end < 0 ? rest : rest.slice(0, end + 1);
}
/** The names the runner would run with these arguments, in its order. */
function planned(args: string[]): string[] {
  const text = execFileSync('node', ['scripts/sabotage.mjs', ...args, '--plan'], {
    cwd: V2,
    env: { ...process.env, GITHUB_OUTPUT: '' },
  }).toString();
  const names = [...text.matchAll(/^ {2}(\S+) — /gm)].map((m) => m[1]!);
  expect(text, 'the whole plan was read').toContain(`\n${names.length} sabotage(s) would run.`);
  return names;
}

// V556: a break with one test in each of two jobs was run by neither; four stood so.
it('every sabotage runs in one of the jobs', () => {
  const run = [...workflow.matchAll(/run: node scripts\/sabotage\.mjs (.+)/g)]
    .map((m) => [...m[1]!.matchAll(/--kind (\w+)/g)].flatMap((k) => ['--kind', k[1]!]))
    .filter((kinds) => kinds.length)
    .flatMap(planned);
  expect(
    planned([]).filter((n) => !run.includes(n)),
    'the sabotages no job runs',
  ).toEqual([]);
});

describe('the sharded sabotage jobs run every sabotage exactly once', () => {
  it.each(['sabotage', 'db-plain', 'e2e-sabotage'])('%s', (name) => {
    const text = job(name);
    const runners = (/^ {8}shard: \[([\d, ]+)\]$/m.exec(text)?.[1] ?? '').split(',').map(Number);
    const counts = [...text.matchAll(/\$\{\{ matrix\.shard \}\}\/(\d+)/g)].map((m) => Number(m[1]));
    const of = counts[0]!;
    expect(new Set(counts).size, `${name}: one shard count, in the name and in every command`).toBe(1);
    expect(runners, `${name}: one runner for each shard`).toEqual(Array.from({ length: of }, (_, i) => i + 1));

    const commands = [...text.matchAll(/run: (node scripts\/sabotage\.mjs .+)/g)].map((m) => m[1]!);
    expect(commands.length, `${name}: it runs the sabotages`).toBeGreaterThan(0);
    for (const c of commands)
      expect(c, `${name}: every command takes its shard`).toContain('--shard ${{ matrix.shard }}/');
    const kinds = [...commands[0]!.matchAll(/--kind (\w+)/g)].flatMap((m) => ['--kind', m[1]!]);
    const whole = planned(kinds);
    expect(whole.length, `${name}: there are sabotages of its kinds`).toBeGreaterThan(0);
    const together = runners.flatMap((k) => planned([...kinds, '--shard', `${k}/${of}`]));
    expect(together.sort(), `${name}: together the shards run every sabotage once`).toEqual(whole.sort());
  });
});
