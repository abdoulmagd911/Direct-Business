// The Pipeline's sums and rules, apart from any screen: the filters, the funnel, what a move asks, and the Edit board
// form. The database says what is true; everything here is worked out from what it answered (V700–V702).
import { formatNumber } from '@/core/i18n/format';
import { readNumber } from '@/core/numbers/read';
import type { Board, BoardField, Card, FieldKind, FieldOption, Named, Stage } from './types';

export const named = (x: Named, locale: string) => (locale === 'ar' && x.name_ar ? x.name_ar : x.name_en);
export const isLost = (s: Pick<Stage, 'meaning'>) => s.meaning === 'lost' || s.meaning === 'cancelled';

// ------------------------------------------------------------------ the views and the filters
export const VIEWS = ['all', 'due_month', 'large'] as const;
export type View = (typeof VIEWS)[number];
export const VALUES = ['large', 'some', 'none'] as const;
export const DUES = ['overdue', 'month', 'none'] as const;
export type Filters = {
  view: View;
  owner?: string;
  partner?: string;
  value?: (typeof VALUES)[number];
  due?: (typeof DUES)[number];
};

const one = <T extends string>(all: readonly T[], v: unknown): T | undefined => all.find((x) => x === v);
const word = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined);

/** The filters of an address or a saved view; whatever it does not know is left out. */
export function readFilters(q: Record<string, unknown>): Filters {
  return {
    view: one(VIEWS, q.view) ?? 'all',
    owner: word(q.owner),
    partner: word(q.partner),
    value: one(VALUES, q.value),
    due: one(DUES, q.due),
  };
}

/** The Pipeline's address for a board and its filters; what is at its start is left out. */
export function boardHref(board: string, f: Filters, card?: string): string {
  const q = new URLSearchParams({ board });
  if (f.view !== 'all') q.set('view', f.view);
  for (const k of ['owner', 'partner', 'value', 'due'] as const) if (f[k]) q.set(k, f[k]);
  if (card) q.set('card', card);
  return `/pipeline?${q.toString()}`;
}

/** A card's value: the field the board says it comes from (its own Value, the award, or a number an admin added). */
export function valueOf(c: Card, field: string): number | null {
  if (field === 'value') return c.value_sar;
  if (field === 'awarded_value') return c.awarded_value_sar ?? null;
  const v = c.field_values?.[field];
  return v === undefined || v === null || v === '' ? null : Number(v);
}

const closed = (c: Card) => ['won', 'signed', 'handed_over', 'onboarded', 'lost', 'cancelled'].includes(c.meaning);
export const isOverdue = (c: Card, today: string) => !!c.due && c.due < today && !closed(c);

type With = { today: string; large: number | null; field: string };
function inView(c: Card, view: View, w: With): boolean {
  if (view === 'due_month') return !!c.due && c.due.slice(0, 7) === w.today.slice(0, 7);
  if (view === 'large') return w.large !== null && (valueOf(c, w.field) ?? -1) >= w.large;
  return true;
}
function inFilters(c: Card, f: Filters, w: With): boolean {
  if (f.owner && c.owner_id !== f.owner) return false;
  if (f.partner && c.partner_id !== f.partner) return false;
  if (f.value === 'large' && !inView(c, 'large', w)) return false;
  if (f.value === 'some' && valueOf(c, w.field) === null) return false;
  if (f.value === 'none' && valueOf(c, w.field) !== null) return false;
  if (f.due === 'overdue' && !isOverdue(c, w.today)) return false;
  if (f.due === 'month' && !inView(c, 'due_month', w)) return false;
  if (f.due === 'none' && c.due) return false;
  return true;
}
export const cardsIn = (cards: Card[], f: Filters, w: With) =>
  cards.filter((c) => inFilters(c, f, w) && inView(c, f.view, w));
/** How many cards each view holds, under the other filters as they stand. */
export function viewCounts(cards: Card[], f: Filters, w: With): Record<View, number> {
  const base = cards.filter((c) => inFilters(c, f, w));
  return {
    all: base.length,
    due_month: base.filter((c) => inView(c, 'due_month', w)).length,
    large: base.filter((c) => inView(c, 'large', w)).length,
  };
}
export const sumOf = (cards: Card[], field: string) => cards.reduce((s, c) => s + (valueOf(c, field) ?? 0), 0);

// ------------------------------------------------------------------ the funnel
export type FunnelStep = {
  stage: Stage;
  /** The cards standing there now, and what they are worth. */
  count: number;
  value: number;
  /** How many came this far or further, and their share of all the cards. */
  reached: number;
  share: number;
  /** Of those, how many went on to the next step shown; null on the last, and where nobody came. */
  next: number | null;
};
export type Funnel = { steps: FunnelStep[]; openValue: number; won: Stage | null; wonRate: number | null };

/**
 * The funnel (V701): the shown stages in order, Lost left out. A card came as far as the stage it stands in or, once
 * lost, as the last one it stood in before, so a lost card still counts for the stages it went through. The step to the
 * next stage is the share of the cards that came this far and went on; first to won is the share of all cards that
 * came as far as the stage the board counts as won.
 */
export function funnelOf(board: Board, cards: Card[]): Funnel {
  const flow = board.stages.filter((s) => !isLost(s));
  const at = new Map(flow.map((s, i) => [s.id, i]));
  const far = (c: Card) => (c.reached === null ? 0 : (at.get(c.reached) ?? 0));
  const won = flow.find((s) => s.id === board.won_stage_id) ?? null;
  const wonAt = won ? at.get(won.id)! : null;
  const shown = flow.filter((s) => s.shown);
  const reached = shown.map((s) => cards.filter((c) => far(c) >= at.get(s.id)!).length);
  const total = cards.length;
  return {
    steps: shown.map((stage, i) => {
      const here = cards.filter((c) => c.stage_id === stage.id);
      const n = reached[i]!;
      return {
        stage,
        count: here.length,
        value: sumOf(here, board.value_field),
        reached: n,
        share: total ? n / total : 0,
        next: i + 1 < shown.length && n > 0 ? reached[i + 1]! / n : null,
      };
    }),
    openValue: sumOf(
      cards.filter((c) => !['lost', 'cancelled'].includes(c.meaning) && (wonAt === null || far(c) < wonAt)),
      board.value_field,
    ),
    won,
    wonRate: wonAt === null || !total ? null : cards.filter((c) => far(c) >= wonAt).length / total,
  };
}

// ------------------------------------------------------------------ moving a card
export type MoveAsk = { lost: boolean; note: boolean; award: boolean; ticket: boolean };

/** What the database will ask for before it takes a move (pipeline.move), so the screen asks it first. */
export function moveAsks(board: Board, card: Card, to: Stage): MoveAsk {
  const order = (id: string) => board.stages.findIndex((s) => s.id === id);
  const from = board.stages.find((s) => s.id === card.stage_id);
  const lost = isLost(to);
  const back = !lost && (!from || isLost(from) || order(to.id) < order(from.id));
  /** The stages this move reaches: the one named and, going forward, each required one on the way. */
  const reaches = (meaning: string) =>
    !back &&
    !lost &&
    (to.meaning === meaning ||
      board.stages.some(
        (s) => s.meaning === meaning && !s.optional && order(s.id) > order(card.stage_id) && order(s.id) < order(to.id),
      ));
  return {
    lost,
    note: back,
    award: board.base === 'tender' && reaches('awarded') && (card.awarded_value_sar ?? null) === null,
    ticket: board.base === 'partnership' && reaches('handed_over') && !card.ticket_ref,
  };
}

// ------------------------------------------------------------------ a card's fields
/** A field's value on a card, as its input holds it. */
export function fieldValue(c: Card, f: BoardField): string {
  const v = f.built_in
    ? {
        partner: c.partner_id,
        owner: c.owner_id,
        value: c.value_sar,
        due: c.due,
        next_step: c.next_step,
        source: c.source,
        awarded_value: c.awarded_value_sar,
        etimad_ref: c.etimad_ref,
        tender_no: c.tender_no,
        ticket_ref: c.ticket_ref,
      }[f.key]
    : c.field_values?.[f.key];
  if (v === null || v === undefined || v === '') return '';
  // a number is written with its thousands apart, as it is read: 610,000
  return f.kind === 'number' ? formatNumber(Number(v), 'en', { maximumFractionDigits: 2 }) : String(v);
}

/** A number as a person types it: "610,000" is 610000; undefined when it is not surely one (V841), or below 0. */
export function typedNumber(v: string): number | null | undefined {
  if (v.trim() === '') return null;
  const n = readNumber(v);
  return n === null || n.startsWith('-') ? undefined : Number(n);
}

const WRITES: Record<string, string> = { owner: 'owner_id', partner: 'partner_id' };
/** What a save sends: only what was changed, the board's own fields under `fields`. Null when a number is not one. */
export function cardChanges(
  fields: BoardField[],
  was: Record<string, string>,
  now: Record<string, string>,
): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  const own: Record<string, unknown> = {};
  if (now.title !== was.title) out.title = now.title;
  for (const f of fields) {
    const v = now[f.key] ?? '';
    if (v === (was[f.key] ?? '')) continue;
    let value: unknown = v.trim() === '' ? null : v.trim();
    if (f.kind === 'number') {
      const n = typedNumber(v);
      if (n === undefined) return null;
      value = n;
    }
    if (f.built_in) out[WRITES[f.key] ?? f.key] = value;
    else own[f.key] = value;
  }
  if (Object.keys(own).length) out.fields = own;
  return out;
}

// ------------------------------------------------------------------ the Edit board form
export type StageRow = Named & {
  ref: string;
  id?: string;
  version?: number;
  shown: boolean;
  cards: number;
  meaning: Stage['meaning'];
};
export type FieldRow = Named & {
  ref: string;
  id?: string;
  key?: string;
  version?: number;
  shown: boolean;
  kind: FieldKind;
  built_in: boolean;
  options: { key?: string; en: string; ar: string }[];
};
export type BoardForm = Named & {
  prefix: string;
  funnel_count: boolean;
  funnel_value: boolean;
  funnel_conversion: boolean;
  value_field: string;
  won_stage: string;
  stages: StageRow[];
  fields: FieldRow[];
};

export function boardForm(b: Board): BoardForm {
  return {
    name_en: b.name_en,
    name_ar: b.name_ar,
    prefix: b.prefix,
    funnel_count: b.funnel_count,
    funnel_value: b.funnel_value,
    funnel_conversion: b.funnel_conversion,
    value_field: b.value_field,
    won_stage: b.won_stage_id ?? '',
    stages: b.stages.map((s) => ({
      ref: s.id,
      id: s.id,
      version: s.version,
      name_en: s.name_en,
      name_ar: s.name_ar,
      shown: s.shown,
      cards: s.cards,
      meaning: s.meaning,
    })),
    // a field is named by its key in `value_field`, a new one by its ref until the database gives it a key
    fields: b.fields.map((f) => ({ ...f, ref: f.key, options: f.options.map((o: FieldOption) => ({ ...o })) })),
  };
}

/** Why a stage cannot be removed: its cards, or what happens there; null when it can. */
export const stageHeld = (s: StageRow): 'cards' | 'meaning' | null =>
  s.meaning !== 'open' ? 'meaning' : s.cards > 0 ? 'cards' : null;

/** The rows with the one at `from` standing at `to`; as they were when there is no such place. */
export function moved<T>(rows: T[], from: number, to: number): T[] {
  if (to < 0 || to >= rows.length || from === to) return rows;
  const out = [...rows];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

export type FormProblem = 'name' | 'stage_name' | 'field_name' | 'options' | 'prefix' | 'no_stage';
const blank = (n: Named) => !n.name_en.trim() && !n.name_ar.trim();
export function boardProblem(f: BoardForm, base: Board['base']): FormProblem | null {
  if (blank(f)) return 'name';
  if (base === 'deal' && !/^[A-Za-z]{2,5}$/.test(f.prefix.trim())) return 'prefix';
  if (f.stages.some(blank)) return 'stage_name';
  if (base !== 'tender' && !f.stages.some((s) => s.meaning === 'open')) return 'no_stage';
  if (f.fields.some(blank)) return 'field_name';
  if (f.fields.some((x) => x.kind === 'list' && !x.built_in && !x.options.some((o) => o.en.trim() || o.ar.trim())))
    return 'options';
  return null;
}

/** A name typed in one language only stands for both until the other is written. */
const both = (n: Named): Named => ({
  name_en: n.name_en.trim() || n.name_ar.trim(),
  name_ar: n.name_ar.trim() || n.name_en.trim(),
});
export function boardWrites(f: BoardForm, base: Board['base']) {
  return {
    ...both(f),
    ...(base === 'deal' ? { prefix: f.prefix.trim().toUpperCase() } : {}),
    funnel_count: f.funnel_count,
    funnel_value: f.funnel_value,
    funnel_conversion: f.funnel_conversion,
    value_field: f.value_field,
    ...(f.won_stage ? { won_stage: f.won_stage } : {}),
    stages: f.stages.map((s) => ({ ref: s.ref, id: s.id, version: s.version, shown: s.shown, ...both(s) })),
    fields: f.fields.map((x) => ({
      ref: x.ref,
      id: x.id,
      version: x.version,
      kind: x.kind,
      shown: x.shown,
      ...both(x),
      ...(x.kind === 'list' && !x.built_in ? { options: x.options } : {}),
    })),
  };
}
