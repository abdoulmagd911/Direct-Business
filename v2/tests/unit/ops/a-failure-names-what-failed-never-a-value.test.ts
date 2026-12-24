import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inLog, Said, toolSaid } from '../../../scripts/ops/said.mjs';

// The log of the backup, the restore and the reset is public (V567). Every value is made up.
// Sabotages: tests/sabotage/backup-and-reset.mjs.
const PRIVATE = 'made.up.person@example.test';

describe('a failure names what failed, never a value', () => {
  it("leaves the refused row out of a tool's error, and keeps the table and the rule", () => {
    const stderr = [
      'pg_restore: while PROCESSING TOC:',
      'pg_restore: from TOC entry 4012; 0 17001 TABLE DATA contact postgres',
      'pg_restore: error: COPY failed for table "contact": ERROR:  new row for relation "contact" violates check constraint "contact_email_check"',
      `DETAIL:  Failing row contains (1, ${PRIVATE}).`,
      `CONTEXT:  COPY contact, line 1: "1\t${PRIVATE}"`,
    ].join('\n');
    const said = toolSaid('pg_restore', { status: 1, stderr }).message;
    expect(said).not.toContain(PRIVATE);
    expect(said).toContain('TABLE DATA contact');
    expect(said).toContain('rule contact_email_check');
    const value = toolSaid('pg_restore', {
      status: 1,
      stderr: `pg_restore: error: COPY failed for table "a": ERROR:  invalid input syntax for type uuid: "${PRIVATE}"`,
    }).message;
    expect(value).not.toContain(PRIVATE);
    expect(value).toContain('invalid input syntax');
  });

  it("leaves values out of the database's own error, and keeps its code, table, rule and the app's key", () => {
    const refused = Object.assign(new Error(`duplicate key: (email)=(${PRIVATE})`), {
      ...{ severity: 'ERROR', code: '23505', detail: `Key (email)=(${PRIVATE}) already exists.` },
      ...{ schema: 'core', table: 'person_email', constraint: 'person_email_one' },
    });
    expect(inLog(refused)).toBe('the database refused: code 23505, table core.person_email, rule person_email_one');
    const own = Object.assign(new Error('setting.rows_never_change'), { severity: 'ERROR', code: 'P0001' });
    expect(inLog(own)).toContain('setting.rows_never_change');
  });

  it('leaves the text out of a parser, a network and a file error', () => {
    let parse: unknown;
    try {
      JSON.parse(`${PRIVATE} is not JSON`);
    } catch (e) {
      parse = e;
    }
    expect(String(parse)).toContain('made');
    expect(inLog(parse)).toBe('syntaxerror, no code');
    expect(inLog(Object.assign(new Error(`open /tmp/${PRIVATE}`), { code: 'ENOENT' }))).toBe('error, ENOENT');
    expect(inLog(PRIVATE)).not.toContain(PRIVATE);
    expect(inLog(new Said('the target is not empty'))).toBe('the target is not empty');
  });

  it('is the only way an error reaches the log of the three', () => {
    for (const f of fs
      .readdirSync('scripts/ops')
      .filter((n) => /^(backup|restore|reset|database|seal|store)\.mjs$/.test(n))) {
      const text = fs.readFileSync(`scripts/ops/${f}`, 'utf8');
      expect(text, f).not.toMatch(/\.stderr|\be\.message|error\.message|new Error\(|String\(e\)/);
      expect((text.match(/console\.error\(/g) ?? []).length, f).toBe((text.match(/inLog\(e\)/g) ?? []).length);
    }
  });
});
