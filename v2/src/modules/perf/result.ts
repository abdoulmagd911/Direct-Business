// The form a typed KPI's monthly result is entered with (Landing 62f, V573). The database decides; this only says early
// what it would refuse, and sends no more than what changed.
import { readNumber } from '@/core/numbers/read';
import type { TypedResult } from './pace';

export type ResultForm = { value: string; asOf: string | undefined; final: boolean; note: string; reason: string };

const VALUE = /^-?\d{1,12}(\.\d{1,2})?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** What was typed as plain digits; text that is not surely one number stays as it is, and is refused (V841). */
const plain = (v: string) => readNumber(v) ?? v.trim();

export function emptyResult(held: TypedResult | null, today: string): ResultForm {
  return {
    value: held ? String(held.value) : '',
    asOf: held?.as_of ?? today,
    final: held?.final ?? false,
    note: held?.note ?? '',
    reason: '',
  };
}

/** Only what differs from the result held, or everything for a first one; null when nothing changed. */
export function resultValues(f: ResultForm, held: TypedResult | null): Record<string, unknown> | null {
  const v: Record<string, unknown> = {};
  const value = plain(f.value);
  if (!held) {
    if (value === '' && !f.final && f.note.trim() === '') return null;
    v.value = value;
    v.as_of = f.asOf;
    if (f.final) v.final = true;
    if (f.note.trim()) v.note = f.note.trim();
    return v;
  }
  if (Number(value) !== Number(held.value)) v.value = value;
  if (f.asOf !== held.as_of) v.as_of = f.asOf;
  if (f.final !== held.final) v.final = f.final;
  if (f.note.trim() !== (held.note ?? '')) v.note = f.note.trim();
  return Object.keys(v).length ? v : null;
}

/** A reason is needed when the result is or becomes Final, or when its month is already in an issued report. */
export function reasonNeeded(f: ResultForm, held: TypedResult | null, issued: boolean): boolean {
  if (held && !resultValues(f, held)) return false;
  return f.final || (held?.final ?? false) || issued;
}

export function resultProblems(f: ResultForm, month: string, today: string, why: boolean): (keyof ResultForm)[] {
  const bad: (keyof ResultForm)[] = [];
  if (!VALUE.test(plain(f.value))) bad.push('value');
  if (!f.asOf || !DAY.test(f.asOf) || f.asOf < month || f.asOf > today) bad.push('asOf');
  if (why && f.reason.trim() === '') bad.push('reason');
  return bad;
}
