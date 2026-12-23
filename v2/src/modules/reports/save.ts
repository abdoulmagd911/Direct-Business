import type { Written } from '@/core/commands/command';
import type { Json } from '@/core/db/database.types';
import { rpc } from '@/core/db/rpc';
import type { Line, Numbering, Report, SetUpAnswer } from './types';

type Ref = Pick<Report, 'id' | 'version'>;
const written = async (call: Promise<Json>) => (await call) as unknown as Written & { id: string };

export const readReport = async (id: string) => (await rpc('report', { p_id: id })) as unknown as Report;

export const addReport = (kind: string, start: string, person: string) =>
  written(rpc('report_add', { p_kind: kind, p_start: start, p_person: person }));

export const changeReport = (r: Ref, person: string, dueOn: string) =>
  written(rpc('report_change', { p_id: r.id, p_version: r.version, p_person: person, p_due_on: dueOn }));

export const removeReport = (r: Ref) => written(rpc('report_remove', { p_id: r.id, p_version: r.version }));

/** The whole list of a typed section, in its order: a line left out is removed. */
export const saveLines = (r: Ref, section: string, lines: Line[]) =>
  written(rpc('report_lines_save', { p_id: r.id, p_version: r.version, p_section: section, p_lines: lines }));

export const saveFigures = (r: Ref, rows: { id: string; target: number | null; actual: number | null }[]) =>
  written(rpc('report_figures_save', { p_id: r.id, p_version: r.version, p_rows: rows }));

/** An issued report is never changed, so its answer carries no change to undo: no Undo is offered (V715). */
export async function issueReport(r: Ref): Promise<Written> {
  await rpc('report_issue', { p_id: r.id, p_version: r.version });
  return {};
}

/** The issued report stays as it is: its correction is a draft of the next version, and its page is opened (V770). */
export const correctReport = (id: string, reason: string) =>
  written(rpc('report_correct', { p_id: id, p_reason: reason }));

type KindSetUp = Omit<SetUpAnswer['kinds'][number], 'id'> & { id: string | null };
export function saveSetUp({ sections, indicators, id, ...kind }: KindSetUp, numbering: Numbering) {
  return written(
    rpc('report_setup_save', {
      p_kind: id as string,
      p_setup: { kind, sections, indicators, numbering } as unknown as Json,
    }),
  );
}

export const removeKind = (id: string) => written(rpc('report_kind_remove', { p_kind: id }));
