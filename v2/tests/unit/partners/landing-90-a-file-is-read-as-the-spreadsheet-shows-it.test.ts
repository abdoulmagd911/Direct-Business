// Landing 90 (V580): an Excel workbook or a CSV file read in the browser into rows of text.
import { describe, expect, it } from 'vitest';
import { MAX_BYTES, decodeText, readFile, separatorOf } from '@/modules/partners/load/read-file';
import { workbook, zipOf } from './xlsx-of';

const bytes = (s: string) => new TextEncoder().encode(s);
const rowsOf = async (b: Uint8Array, sheet = 0) => {
  const r = await readFile(b);
  if ('problem' in r) throw new Error(r.problem);
  return r.sheets[sheet]!.rows;
};

describe('an Excel workbook', () => {
  it('reads shared words, plain numbers, formula answers and Arabic, each in its own column', async () => {
    const book = workbook(
      [
        {
          name: 'Clients',
          xml:
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
            '<row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3"><v>3.00000000000003E+14</v></c><c r="C3" t="str"><f>A1</f><v>x &amp; y</v></c></row>',
        },
      ],
      '<si><t>Name</t></si><si><r><t>Cli</t></r><r><t xml:space="preserve">ent ID</t></r></si><si><t>شركة تجريبية</t><rPh sb="0" eb="1"><t>zzz</t></rPh></si>',
    );
    expect(await rowsOf(book)).toEqual([['Name', '', 'Client ID'], [], ['شركة تجريبية', '300000000000003', 'x & y']]);
  });

  it('keeps a long number whole, a whole number without its .0, and leaves out a cell in error', async () => {
    const book = workbook([
      {
        name: 'S',
        xml: '<row><c><v>310000000000013</v></c><c><v>12345.0</v></c><c t="e"><v>#N/A</v></c><c><v>1.5</v></c></row>',
      },
    ]);
    expect(await rowsOf(book)).toEqual([['310000000000013', '12345', '', '1.5']]);
  });

  it('reads words written inside the cell, and parts whose tags carry a prefix', async () => {
    const book = zipOf({
      'xl/workbook.xml': '<x:workbook><x:sheets><x:sheet name="A" sheetId="1" r:id="r1"/></x:sheets></x:workbook>',
      'xl/_rels/workbook.xml.rels':
        '<Relationships><Relationship Id="r1" Target="/xl/worksheets/a.xml"/></Relationships>',
      'xl/worksheets/a.xml':
        '<x:worksheet><x:sheetData><x:row r="1"><x:c r="B1" t="inlineStr"><x:is><x:t>TEST One</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>',
    });
    expect(await rowsOf(book)).toEqual([['', 'TEST One']]);
  });

  it('offers every sheet that shows and holds something, and not a hidden one', async () => {
    const one = '<row r="1"><c r="A1"><v>1</v></c></row>';
    const r = await readFile(
      workbook([
        { name: 'Old', xml: one, state: 'hidden' },
        { name: 'Empty', xml: '' },
        { name: 'A &amp; B', xml: one },
        { name: 'Last', xml: one },
      ]),
    );
    expect('sheets' in r && r.sheets.map((s) => s.name)).toEqual(['A & B', 'Last']);
  });
});

describe('a file that is not a list says which', () => {
  it.each([
    ['nothing in it', new Uint8Array(), 'empty'],
    ['only blank lines', bytes('\n \n,,\n'), 'empty'],
    ['the old Excel format', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2]), 'old_excel'],
    [
      'a workbook with a password',
      new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, ...[...'EncryptedPackage'].flatMap((c) => [c.charCodeAt(0), 0])]),
      'locked',
    ],
    ['a PDF', bytes('%PDF-1.7 …'), 'not_a_table'],
    ['a web page', bytes('<html><table></table></html>'), 'not_a_table'],
    ['a Word document', zipOf({ 'word/document.xml': '<a/>' }), 'not_a_table'],
    ['a zip cut short', workbook([{ name: 'S', xml: '' }]).slice(0, 80), 'broken'],
    ['a file past the limit', new Uint8Array(MAX_BYTES + 1), 'too_big'],
  ])('%s', async (_, b, problem) => {
    expect(await readFile(b)).toEqual({ problem });
  });
});

describe('a CSV file', () => {
  it('is cut at the separator it uses, with quoted ones left alone', async () => {
    expect(separatorOf('a,b,c\n1,2,3')).toBe(',');
    expect(separatorOf('"a,b,c,d";b\n"1,2,3";2')).toBe(';');
    expect(await rowsOf(bytes('Name;City\nTEST One;"Riyadh; north"'))).toEqual([
      ['Name', 'City'],
      ['TEST One', 'Riyadh; north'],
    ]);
    expect(await rowsOf(bytes('sep=|\nName|City'))).toEqual([['Name', 'City']]);
    expect(await rowsOf(bytes('Name\tCity\nA\tB'))).toEqual([
      ['Name', 'City'],
      ['A', 'B'],
    ]);
  });

  it('reads Arabic saved as UTF-8, as Unicode text and in the old Windows page', () => {
    expect(decodeText(bytes('شركة'))).toBe('شركة');
    const wide = new Uint8Array([
      0xff,
      0xfe,
      ...[...'شركة'].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8]),
    ]);
    expect(decodeText(wide)).toBe('شركة');
    expect(decodeText(new Uint8Array([0xd4, 0xd1, 0xdf, 0xc9]))).toBe('شركة');
  });
});
