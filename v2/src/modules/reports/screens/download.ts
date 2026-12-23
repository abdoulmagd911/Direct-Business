import type { Outline } from '../export/outline';
import { csvOf } from '../export/outline';
import { pptx } from '../export/pptx';

const TYPE = {
  csv: 'text/csv;charset=utf-8',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

/** `RPT-2026-014`, or the report's own title and period while it has no number. */
export const fileName = (o: Outline, number: string | null) =>
  (number ?? `${o.title} ${o.period}`).replace(/[\u2066\u2069]/g, '').replace(/[\\/:*?"<>|\s]+/g, '-');

export function download(format: 'csv' | 'pptx', o: Outline, number: string | null) {
  const url = URL.createObjectURL(new Blob([format === 'csv' ? csvOf(o) : pptx(o)], { type: TYPE[format] }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileName(o, number)}.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}
