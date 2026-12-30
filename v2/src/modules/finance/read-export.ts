// A Direct Payments export as rows, from the .xlsx file it produces or from a .csv (V598). In a workbook, the sheet read is
// the first one whose headings are a known export's; when none is, the first sheet, so the screen can show its columns.
import { detectSignature, parseCsv } from '@/modules/imports';
import { readFile, type FileProblem } from '@/modules/partners/load/read-file';

export const EXPORT_FILES = '.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function readExport(file: File): Promise<{ rows: string[][] } | { problem: FileProblem }> {
  if (!/\.xls[xmb]?$/i.test(file.name)) return { rows: parseCsv(await file.text()) };
  const read = await readFile(new Uint8Array(await file.arrayBuffer()));
  if ('problem' in read) return read;
  const known = read.sheets.find((s) => detectSignature(s.rows[0] ?? []).recognised);
  return { rows: (known ?? read.sheets[0]!).rows };
}
