import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The runner's log is a pipe on CI. It used to leave with process.exit while its last lines were still waiting to be
// written: 78 verdicts of a database run were missing, the red one among them. Driven here for real, in a throwaway git
// repository, with more output than a pipe holds (64 KB) and a reader that starts late.
// Sabotages: tests/sabotage/sabotage-select.mjs.
const V2 = path.resolve(import.meta.dirname, '../../..');
const COUNT = 400;
const long = (n: number) => `demo-${String(n).padStart(3, '0')}-${'x'.repeat(200)}`;
let repo = '';

function write(file: string, content: string) {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  fs.writeFileSync(path.join(repo, file), content);
}
/** What a reader that starts a second late gets, and the code the runner left with. */
function read(args: string) {
  const out = execFileSync(
    'sh',
    ['-c', `{ node v2/scripts/sabotage.mjs ${args}; echo $? > code; } | { sleep 1; cat; }`],
    { cwd: repo, env: { ...process.env, GITHUB_OUTPUT: '' }, maxBuffer: 16 << 20 },
  ).toString();
  return { out, code: Number(fs.readFileSync(path.join(repo, 'code'), 'utf8')) };
}

beforeAll(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), 'sabotage-last-line-'));
  execFileSync('git', ['init', '-q'], { cwd: repo });
  for (const f of ['sabotage.mjs', 'sabotage-select.mjs', 'sabotage-red.mjs'])
    fs.cpSync(path.join(V2, 'scripts', f), path.join(repo, 'v2/scripts', f));
  // a check that is red only while the word "good" is gone from the demo file
  write('v2/demo.txt', 'good\n');
  write(
    'v2/scripts/checks/run.mjs',
    "import fs from 'node:fs';\nif (!fs.readFileSync('demo.txt', 'utf8').includes('good')) { console.log('went bad'); process.exit(1); }\n",
  );
  // the last one is a true red; every other finds nothing to break, which is a failure
  write(
    'v2/tests/sabotage/demo.mjs',
    `const long = (n) => 'demo-' + String(n).padStart(3, '0') + '-' + 'x'.repeat(200);
export const sabotages = Array.from({ length: ${COUNT} }, (_, n) => ({
  name: long(n), breaks: ['check:demo'], expect: 'went bad',
  edits: [{ file: 'demo.txt', find: n === ${COUNT - 1} ? 'good' : 'not there', replace: 'bad' }],
}));
`,
  );
}, 60_000);
afterAll(() => fs.rmSync(repo, { recursive: true, force: true }));

describe('the sabotage runner writes its last lines whole, however slowly they are read', () => {
  it('every verdict, the count and the exit code', () => {
    const { out, code } = read('--kind check');
    const [rows = '', end = ''] = out.split(
      `\n${COUNT} sabotage(s), ${COUNT} target run(s), ${COUNT - 1} failure(s).\n`,
    );
    const verdicts = [...rows.matchAll(/^(demo-\d{3})-x+ (?:\(plant\)|check:demo) +(FAILED|red, as it must be)/gm)];
    expect(verdicts.length, 'every verdict reaches a slow reader').toBe(COUNT);
    expect(out.length, 'more than a pipe holds').toBeGreaterThan(128 * 1024);
    expect(verdicts.at(-1)![2]).toBe('red, as it must be');
    const again = [...end.matchAll(/^(demo-\d{3})-x+ .*FAILED/gm)].map((m) => m[1]);
    expect(again, 'the red is said once more at the very end').toEqual(verdicts.slice(0, -1).map((m) => m[1]));
    expect(end, 'and only the reds').not.toContain('red, as it must be');
    expect(code, 'a failure still ends with 1').toBe(1);
  });
  it('a run without a failure ends with 0 and names no red', () => {
    const { out, code } = read(`--only ${long(COUNT - 1)}`);
    expect(out).toMatch(/1 sabotage\(s\), 1 target run\(s\), 0 failure\(s\)\.\n$/);
    expect(code).toBe(0);
  });
  it('the plan', () => {
    const { out, code } = read('--plan');
    expect(out.match(/^ {2}demo-\d{3}/gm)?.length, 'the whole plan reaches a slow reader').toBe(COUNT);
    expect(out).toMatch(new RegExp(`${COUNT} sabotage\\(s\\) would run\\.\\n$`));
    expect(code).toBe(0);
  });
});
