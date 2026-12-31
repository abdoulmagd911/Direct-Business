import { describe, expect, it } from 'vitest';
import check from '../../../scripts/checks/screen-words.mjs';
import { findings, fixture } from './helpers';

// Sabotages: tests/sabotage/screens.mjs "blind-holder-words" and "holder-words-read-the-keys" turn this red.
describe('the screen-words check refuses Owner and client on screen (V576)', () => {
  it('refuses them in both catalogs and in JSX text', async () => {
    const root = fixture({
      'messages/en.json': JSON.stringify({ a: 'Owner', b: 'New clients', c: "The task's owner is told" }, null, 1),
      'messages/ar.json': JSON.stringify({ a: 'المالك', b: 'شركاء جدد', c: 'يُبلَّغ مالك المهمة' }, null, 1),
      'src/ui/a.tsx': `export const A = () => <h1>Set the owner</h1>;\nexport const B = () => <p>Waiting on client</p>;\n`,
    });
    const got = await findings(check, root);
    const lines = (f: string) => got.filter((x) => x.file === f).map((x) => x.line);
    expect(lines('messages/en.json')).toEqual([2, 3, 4]);
    expect(lines('messages/ar.json')).toEqual([2, 4]);
    expect(lines('src/ui/a.tsx')).toEqual([1, 2]);
    expect(got[0]?.message).toContain('say Responsible / Partner');
  });

  it('lets through keys, value names, the Client ID and the workspace owner', async () => {
    const root = fixture({
      'messages/en.json': JSON.stringify(
        {
          owner: 'Responsible',
          clients: 'Partners',
          bar: 'TEST user (you are {owner})',
          id: 'Client ID',
          ids: 'No client IDs yet',
          number: 'Client number {client} is on no organisation',
          test: "Only the workspace owner's account can sign in as a test user.",
        },
        null,
        1,
      ),
      'messages/ar.json': JSON.stringify({ test: 'حساب مالك منصّة العمل وحده', id: 'رقم العميل' }, null, 1),
      'src/ui/a.tsx': `const owner = row.owner;\nexport const A = () => <h1 data-owner={owner}>Responsible</h1>;\n`,
    });
    expect(await findings(check, root)).toEqual([]);
  });

  // Sabotage: tests/sabotage/screens.mjs "blind-retired-arabic".
  it('refuses an Arabic word that was replaced, in the Arabic catalog only', async () => {
    const root = fixture({
      'messages/en.json': JSON.stringify({ a: 'Tender', b: 'Target' }, null, 1),
      'messages/ar.json': JSON.stringify(
        {
          a: 'مناقصة',
          b: 'المستهدف',
          c: 'منافسة',
          d: 'الهدف',
          e: 'مساحة العمل',
          f: 'منصّة العمل',
          g: 'يومًا',
          h: 'الفعلي',
          i: 'الربح الفعلي',
        },
        null,
        1,
      ),
      'src/a.ts': `export const headings = ['مناقصة'];\n`,
    });
    const got = await findings(check, root);
    expect(got.map((x) => `${x.file}:${x.line}`)).toEqual([
      'messages/ar.json:2',
      'messages/ar.json:3',
      'messages/ar.json:6',
      'messages/ar.json:9',
    ]);
    expect(got[0]?.message).toContain('V826');
  });
});
