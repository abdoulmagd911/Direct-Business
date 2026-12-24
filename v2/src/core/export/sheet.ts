// A list as a file (V780, V83, V391): the one place that writes a spreadsheet file (CSV) and reads a list to its end.

export type Cell = string | number | null | undefined;
/** The file before it is written: its headings, then its rows. */
export type Sheet = { heads: string[]; rows: Cell[][] };
/** One column of a list's file: its heading, and what a row holds in it. */
export type Column<T> = [head: string, of: (row: T) => Cell];

/**
 * One spreadsheet cell. Text that starts with = + - @ (or a tab or a return) would be read as a formula when the
 * file is opened in a spreadsheet — a title "=1+1" became a sum — so such text is kept as text with a leading
 * apostrophe. A number goes in as the number it is, rounded to the halala.
 */
export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return '""';
  if (typeof v === 'number') return String(Math.round(v * 100) / 100);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${s.replaceAll('"', '""')}"`;
}

export const sheetOf = <T>(columns: Column<T>[], rows: readonly T[]): Sheet => ({
  heads: columns.map(([head]) => head),
  rows: rows.map((r) => columns.map(([, of]) => of(r))),
});

/** The file's text: a byte-order mark first, so a spreadsheet opens it as UTF-8 and the Arabic reads as Arabic. */
export const csvText = (lines: Cell[][]): string => '\uFEFF' + lines.map((r) => r.map(csvCell).join(',')).join('\r\n');

/** A page of a list, as the lists' reads answer it. */
type Page<T> = { rows: T[]; total: number };

/**
 * Every row of a list, page after page until the last (OA8). A row that moved between two pages while they were read
 * would be missed or come twice: the rows are counted against the list's own total, read once more when they differ,
 * and refused when they still do — a file with a row missing is never saved as if it were whole.
 */
export async function readToEnd<T>(
  read: (limit: number, offset: number) => Promise<Page<T>>,
  size: number,
  key: (row: T) => string,
): Promise<T[]> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const found = new Map<string, T>();
    let total = 0;
    for (let offset = 0; offset === 0 || offset < total; offset += size) {
      const page = await read(size, offset);
      total = page.total;
      for (const r of page.rows) found.set(key(r), r);
      if (page.rows.length === 0) break;
    }
    if (found.size === total) return [...found.values()];
  }
  throw new Error('export.incomplete');
}

/** Hands the file to the browser. */
export function saveCsv(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
