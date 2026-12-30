import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { redPart } from '../../../scripts/sabotage-red.mjs';

// V556: a sabotage is proven only by what failed. The name of a test that passed, or an SQL test's own title, is no
// reason. The runner is driven for real in a throwaway git repository whose browser run is a stand-in that prints one
// passed and one failed test. Sabotages: tests/sabotage/sabotage-select.mjs.
const V2 = path.resolve(import.meta.dirname, '../../..');
let repo = '';

describe('what counts as the failure', () => {
  const list = [
    '  ✓  1 [chromium] › tests/e2e/demo.spec.ts:3:1 › the list opens (1.2s)',
    '  -  2 [chromium] › tests/e2e/demo.spec.ts:9:1 › the phone half',
    '  ✘  3 [chromium] › tests/e2e/demo.spec.ts:12:1 › the box saves (3.0s)',
    '    Error: the save goes through',
  ].join('\n');
  it('of a browser run: not the tests that passed or were skipped', () => {
    const red = redPart('e2e:tests/e2e/demo.spec.ts', list);
    expect(red).not.toContain('the list opens');
    expect(red).not.toContain('the phone half');
    expect(red).toContain('the box saves');
    expect(red).toContain('the save goes through');
  });
  it('of an SQL test: its reason, not its title or its file', () => {
    const red = redPart(
      'sql:DEMO-01',
      'FAIL  DEMO-01    an outcome is added\n        supabase/tests/demo/DEMO-01-an-outcome.sql\n        ERROR:  FAIL: its use is counted',
    );
    expect(red).not.toContain('an outcome');
    expect(red).toContain('its use is counted');
  });
  it('of anything else: all of it', () => {
    expect(redPart('unit:tests/unit/demo.test.ts', list)).toBe(list);
  });
});

describe('the runner', () => {
  const write = (file: string, content: string, mode?: number) => {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), content, { mode });
  };
  beforeAll(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'sabotage-red-'));
    execFileSync('git', ['init', '-q'], { cwd: repo });
    for (const f of ['sabotage.mjs', 'sabotage-select.mjs', 'sabotage-red.mjs'])
      fs.cpSync(path.join(V2, 'scripts', f), path.join(repo, 'v2/scripts', f));
    write('v2/demo.txt', 'good\n');
    write(
      'bin/pnpm',
      `#!/bin/sh
[ "$1" = build ] && exit 0
echo "  ✓  1 [chromium] › tests/e2e/demo.spec.ts:3:1 › the list opens (1.2s)"
echo "  ✘  2 [chromium] › tests/e2e/demo.spec.ts:9:1 › the box saves (1.2s)"
exit 1
`,
      0o755,
    );
    const one = (name: string, says: string) =>
      `{ name: '${name}', breaks: ['e2e:tests/e2e/demo.spec.ts'], expect: '${says}', edits: [{ file: 'demo.txt', find: 'good', replace: 'bad' }] }`;
    write(
      'v2/tests/sabotage/demo.mjs',
      `export const sabotages = [${[one('honest', 'the box saves'), one('loose', 'the list opens'), one('listed', 'the list opens')].join(', ')}];\n`,
    );
    write('v2/tests/sabotage/unproven.txt', '# not proven yet\nlisted\n');
  });
  afterAll(() => fs.rmSync(repo, { recursive: true, force: true }));
  const verdict = (name: string) => {
    try {
      const out = execFileSync('node', ['v2/scripts/sabotage.mjs', '--only', name], {
        cwd: repo,
        env: { ...process.env, PATH: `${path.join(repo, 'bin')}:${process.env.PATH}` },
      });
      return { code: 0, out: out.toString() };
    } catch (e) {
      const r = e as { status: number; stdout: Buffer };
      return { code: r.status, out: r.stdout.toString() };
    }
  };
  it('passes a sabotage whose own test failed', () => {
    const { code, out } = verdict('honest');
    expect(out).toContain('red, as it must be');
    expect(code).toBe(0);
  });
  it('fails one whose words are only a passing test’s name', () => {
    const { code, out } = verdict('loose');
    expect(out).toContain('nothing that failed says "the list opens"');
    expect(code, 'a sabotage that proves nothing is a failure').toBe(1);
  });
  it('tells of one on the list, without failing', () => {
    const { code, out } = verdict('listed');
    expect(out).toContain('it proves nothing yet (tests/sabotage/unproven.txt)');
    expect(code).toBe(0);
  });
});
