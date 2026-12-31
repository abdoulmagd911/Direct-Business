import { parseCsv } from '@/modules/imports/csv';

// Landing 90 (V580): a list of organisations read in the browser, from an Excel workbook (.xlsx) or a CSV file, into
// rows of text. The file never leaves the browser; only the rows a person loads do. An .xlsx is a zip of XML, which
// the browser can open by itself, so this needs no library.

export type Sheet = { name: string; rows: string[][] };
export type FileProblem = 'empty' | 'too_big' | 'old_excel' | 'locked' | 'not_a_table' | 'broken';
export type FileReading = { sheets: Sheet[] } | { problem: FileProblem };

export const MAX_BYTES = 20 * 1024 * 1024;
/** What one part of a workbook may unpack to: a small file made to fill the memory is refused. */
const MAX_UNPACKED = 150 * 1024 * 1024;
const MAX_COLUMNS = 300;

class Refused extends Error {
  constructor(readonly problem: FileProblem) {
    super(problem);
  }
}

export async function readFile(bytes: Uint8Array): Promise<FileReading> {
  try {
    if (!bytes.length) throw new Refused('empty');
    if (bytes.length > MAX_BYTES) throw new Refused('too_big');
    const starts = (...b: number[]) => b.every((x, i) => bytes[i] === x);
    // the old binary Excel format, and a workbook locked with a password, share one container
    if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new Refused(hasText(bytes, 'EncryptedPackage') ? 'locked' : 'old_excel');
    const sheets = starts(0x50, 0x4b)
      ? await readWorkbook(bytes)
      : starts(0x25, 0x50, 0x44, 0x46) // a PDF
        ? refuse('not_a_table')
        : [{ name: '', rows: readText(bytes) }];
    const full = sheets.filter((s) => s.rows.some((r) => r.some((c) => c.trim() !== '')));
    return full.length ? { sheets: full } : { problem: 'empty' };
  } catch (e) {
    return { problem: e instanceof Refused ? e.problem : 'broken' };
  }
}

function refuse(problem: FileProblem): never {
  throw new Refused(problem);
}

/** Whether a UTF-16 name stands in the bytes (the names inside the old container). */
function hasText(bytes: Uint8Array, text: string): boolean {
  const want = [...text].flatMap((c) => [c.charCodeAt(0), 0]);
  outer: for (let i = 0; i + want.length <= bytes.length; i++) {
    for (let j = 0; j < want.length; j++) if (bytes[i + j] !== want[j]) continue outer;
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- text

/** The words of a text file: UTF-8, the UTF-16 Excel calls "Unicode text", or the old Arabic Windows page. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1256').decode(bytes);
  }
}

function readText(bytes: Uint8Array): string[][] {
  const text = decodeText(bytes).replace(/^\u{FEFF}/u, '');
  if (text.includes('\u{0000}')) refuse('not_a_table');
  if (/^\s*<(!doctype|html|\?xml|table)/i.test(text)) refuse('not_a_table');
  // Excel may name the separator on a first line of its own
  const named = /^sep=(.)\r?\n/i.exec(text);
  return parseCsv(named ? text.slice(named[0].length) : text, named?.[1] ?? separatorOf(text));
}

/** The separator that cuts the first lines into the most cells, quoted text left aside. */
export function separatorOf(text: string): string {
  const top = text
    .slice(0, 20_000)
    .replace(/"(?:[^"]|"")*"/g, '')
    .split(/\r?\n/)
    .slice(0, 20);
  let best = ',';
  let most = 0;
  for (const s of [',', ';', '\t', '|']) {
    const cells = top.reduce((n, line) => n + line.split(s).length - 1, 0);
    if (cells > most) [best, most] = [s, cells];
  }
  return best;
}

// ---------------------------------------------------------------- the workbook

type Entry = { method: number; size: number; at: number };

/** The zip's own list of its files, read from its end. */
function entriesOf(bytes: Uint8Array): Map<string, Entry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) refuse('broken');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = new Map<string, Entry>();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) refuse('broken');
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    out.set(name.replace(/^\//, ''), {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      at: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return out;
}

async function textOf(bytes: Uint8Array, e: Entry): Promise<string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(e.at, true) !== 0x04034b50) refuse('broken');
  const from = e.at + 30 + view.getUint16(e.at + 26, true) + view.getUint16(e.at + 28, true);
  const packed = bytes.slice(from, from + e.size);
  if (e.method === 0) return new TextDecoder().decode(packed);
  if (e.method !== 8) refuse('broken');
  const unpack = new DecompressionStream('deflate-raw');
  const writer = unpack.writable.getWriter();
  // a broken part fails the read below; these two would only repeat it
  writer.write(packed).catch(() => {});
  writer.close().catch(() => {});
  const reader = unpack.readable.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_UNPACKED) {
      void reader.cancel().catch(() => {});
      refuse('too_big');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (s: string) =>
  s
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex?: string, dec?: string, name?: string) => {
      const code = hex ? parseInt(hex, 16) : dec ? +dec : NaN;
      if (code <= 0x10ffff) return String.fromCodePoint(code);
      return (name && NAMED[name]) ?? all;
    })
    .replace(/_x000D_/g, '');

const attribute = (tag: string, name: string) => {
  const m = new RegExp(`(?:^|\\s)(?:\\w+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return m ? unescapeXml(m[1] ?? m[2] ?? '') : undefined;
};

/** The words of a cell or a shared string: every run of text, without the pronunciation guides Excel keeps. */
function runs(xml: string): string {
  let out = '';
  const bare = xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '');
  for (const m of bare.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<\/(?:\w+:)?t>/g)) out += m[1];
  return unescapeXml(out);
}

/**
 * A number as the spreadsheet shows it, to its 15 digits and never with an exponent: 300000000000003, not
 * 3.00000000000003E+14, and 0.07, not 7.0000000000000007E-2, which was read as 7 (V842).
 */
export function plainNumber(raw: string): string {
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n)) return raw;
  if (Number.isSafeInteger(n)) return n.toFixed(0);
  if (/^-?\d+$/.test(raw.trim())) return raw.trim(); // a long reference keeps every digit it was written with
  const [digits, power] = String(Number(n.toPrecision(15))).split('e');
  if (power === undefined) return digits!;
  const [, minus, whole, part = ''] = /^(-?)(\d)(?:\.(\d+))?$/.exec(digits!)!;
  const places = Number(power);
  return places < 0
    ? `${minus}0.${'0'.repeat(-places - 1)}${whole}${part}`
    : `${minus}${(whole + part).padEnd(places + 1, '0')}`;
}

function columnOf(ref: string): number {
  let n = 0;
  for (const c of ref) {
    const d = c.charCodeAt(0) - 64;
    if (d < 1 || d > 26) break;
    n = n * 26 + d;
  }
  return n - 1;
}

function sheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  let next = 0;
  for (const m of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    // a blank row is left out of the file, and its number still counts
    const at = Number(attribute(m[1]!, 'r') ?? next + 1) - 1;
    if (at > 1_048_576) refuse('broken');
    next = at + 1;
    const cells: string[] = [];
    let column = 0;
    for (const c of (m[2] ?? '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = attribute(c[1]!, 'r');
      if (ref) column = columnOf(ref);
      const inside = c[2] ?? '';
      const type = attribute(c[1]!, 't') ?? 'n';
      const v = /<(?:\w+:)?v(?:\s[^>]*)?>([^<]*)<\/(?:\w+:)?v>/.exec(inside)?.[1];
      let value = '';
      if (type === 'inlineStr') value = runs(inside);
      else if (v === undefined || type === 'e') value = '';
      else if (type === 's') value = shared[+v] ?? '';
      else if (type === 'n') value = plainNumber(v);
      else value = unescapeXml(v);
      if (value !== '' && column >= 0 && column < MAX_COLUMNS) {
        while (cells.length < column) cells.push('');
        cells[column] = value;
      }
      column++;
    }
    if (cells.length) rows[at] = cells;
  }
  return Array.from(rows, (r) => r ?? []);
}

async function readWorkbook(bytes: Uint8Array): Promise<Sheet[]> {
  const files = entriesOf(bytes);
  const read = async (name: string) => {
    const e = files.get(name);
    return e ? textOf(bytes, e) : null;
  };
  const book = await read('xl/workbook.xml');
  if (!book) return refuse(files.has('mimetype') || files.has('word/document.xml') ? 'not_a_table' : 'broken');
  const targets = new Map<string, string>();
  for (const m of ((await read('xl/_rels/workbook.xml.rels')) ?? '').matchAll(/<(?:\w+:)?Relationship\b([^>]*)>/g)) {
    const target = attribute(m[1]!, 'Target') ?? '';
    targets.set(attribute(m[1]!, 'Id') ?? '', target.startsWith('/') ? target.slice(1) : `xl/${target}`);
  }
  const shared: string[] = [];
  for (const m of ((await read('xl/sharedStrings.xml')) ?? '').matchAll(
    /<(?:\w+:)?si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g,
  ))
    shared.push(runs(m[1] ?? ''));
  const listed = [...book.matchAll(/<(?:\w+:)?sheet\b([^>]*)>/g)].map((m) => ({
    name: attribute(m[1]!, 'name') ?? '',
    hidden: /hidden/i.test(attribute(m[1]!, 'state') ?? ''),
    file: targets.get(attribute(m[1]!, 'id') ?? '') ?? '',
  }));
  const seen = listed.some((s) => !s.hidden) ? listed.filter((s) => !s.hidden) : listed;
  const out: Sheet[] = [];
  for (const s of seen) {
    const xml = await read(s.file);
    if (xml !== null) out.push({ name: s.name, rows: sheetRows(xml, shared) });
  }
  return out;
}
