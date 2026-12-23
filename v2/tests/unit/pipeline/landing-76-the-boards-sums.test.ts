/**
 * Landing 76 (V700 to V702): the Pipeline's sums and rules apart from the screen — the views and filters, the funnel,
 * what a move asks, what a save sends, and the Edit board form. Every value is made up.
 * Sabotage: tests/sabotage/landing-76.mjs.
 */
import { describe, expect, it } from 'vitest';
import {
  boardForm,
  boardHref,
  boardProblem,
  boardWrites,
  cardChanges,
  cardsIn,
  fieldValue,
  funnelOf,
  moveAsks,
  moved,
  readFilters,
  stageHeld,
  typedNumber,
  viewCounts,
} from '@/modules/pipeline/board';
import type { Board, BoardField, Card, Stage } from '@/modules/pipeline/types';

const TODAY = '2026-12-20';
const stage = (key: string, meaning: Stage['meaning'] = 'open', more: Partial<Stage> = {}): Stage => ({
  id: `s-${key}`,
  key,
  name_en: key,
  name_ar: key,
  meaning,
  shown: true,
  optional: false,
  version: 1,
  cards: 0,
  ...more,
});
const field = (key: string, kind: BoardField['kind'], more: Partial<BoardField> = {}): BoardField => ({
  id: `f-${key}`,
  key,
  name_en: key,
  name_ar: key,
  kind,
  built_in: true,
  options: [],
  shown: true,
  version: 1,
  ...more,
});
const board = (more: Partial<Board> = {}): Board => ({
  id: 'b',
  key: 'made_up',
  base: 'deal',
  entity: 'deal',
  prefix: 'TST',
  version: 3,
  name_en: 'Made-up deals',
  name_ar: 'صفقات',
  funnel_count: true,
  funnel_value: true,
  funnel_conversion: true,
  value_field: 'value',
  won_stage_id: 's-won',
  stages: [
    stage('lead'),
    stage('contacted'),
    stage('proposal'),
    stage('negotiation'),
    stage('won', 'won'),
    stage('lost', 'lost', { shown: false }),
  ],
  fields: [
    field('partner', 'link'),
    field('owner', 'person'),
    field('value', 'number'),
    field('due', 'date'),
    field('people', 'number', { built_in: false }),
  ],
  ...more,
});
let n = 0;
const card = (at: string, value: number | null = null, more: Partial<Card> = {}): Card => {
  const s = board().stages.find((x) => x.key === at)!;
  n += 1;
  return {
    id: `c${n}`,
    number: `TST-2026-${n}`,
    title: `Made-up card ${n}`,
    partner_id: 'p1',
    partner_en: 'Made-up partner',
    partner_ar: null,
    owner_id: 'o1',
    stage_id: s.id,
    stage: s.key,
    meaning: s.meaning,
    reached: s.id,
    source: 'referral',
    value_sar: value,
    due: null,
    next_step: null,
    field_values: {},
    level: 'own',
    version: 1,
    ...more,
  };
};
const many = (at: string, count: number, value: number) => Array.from({ length: count }, () => card(at, value));

describe('the funnel', () => {
  // the board's own example: 5, 4, 3, 2 and 2 cards
  const cards = [
    ...many('lead', 5, 100),
    ...many('contacted', 4, 100),
    ...many('proposal', 3, 100),
    ...many('negotiation', 2, 100),
    ...many('won', 2, 100),
  ];
  it('counts the cards at each stage and the share that went on', () => {
    const f = funnelOf(board(), cards);
    expect(f.steps.map((s) => s.count)).toEqual([5, 4, 3, 2, 2]);
    expect(f.steps.map((s) => s.reached)).toEqual([16, 11, 7, 4, 2]);
    expect(f.steps.map((s) => (s.next === null ? null : Math.round(s.next * 100)))).toEqual([69, 64, 57, 50, null]);
    expect(Math.round(f.wonRate! * 100)).toBe(13);
    expect(f.openValue).toBe(1400);
  });
  it('a lost card still counts for the stages it went through, and its value is not open', () => {
    const f = funnelOf(board(), [card('lead', 100), card('lost', 900, { reached: 's-proposal' })]);
    expect(f.steps.map((s) => s.reached)).toEqual([2, 1, 1, 0, 0]);
    expect(f.steps.map((s) => s.count)).toEqual([1, 0, 0, 0, 0]);
    expect(f.openValue).toBe(100);
  });
  it('a hidden stage is not drawn, and the step passes over it', () => {
    const b = board();
    b.stages[1]!.shown = false;
    const f = funnelOf(b, [card('lead'), card('contacted'), card('proposal')]);
    expect(f.steps.map((s) => s.stage.key)).toEqual(['lead', 'proposal', 'negotiation', 'won']);
    expect(f.steps[0]!.next).toBeCloseTo(1 / 3);
  });
  it('the value comes from the field the board names, and an empty board divides by nothing', () => {
    const b = board({ value_field: 'people' });
    expect(funnelOf(b, [card('lead', 100, { field_values: { people: '40' } })]).steps[0]!.value).toBe(40);
    const empty = funnelOf(board(), []);
    expect([empty.wonRate, empty.steps[0]!.next, empty.steps[0]!.share]).toEqual([null, null, 0]);
  });
});

describe('the views and filters', () => {
  const w = { today: TODAY, large: 400, field: 'value' };
  const cards = [
    card('lead', 500, { due: '2026-12-02' }),
    card('lead', 100, { due: '2027-01-02', owner_id: 'o2' }),
    card('won', 400, { due: '2026-12-01' }),
    card('lead'),
  ];
  it('counts due this month and the large deals from the setting', () => {
    expect(viewCounts(cards, { view: 'all' }, w)).toEqual({ all: 4, due_month: 2, large: 2 });
    expect(viewCounts(cards, { view: 'all' }, { ...w, large: null }).large).toBe(0);
  });
  it('filters by person, value and due day; a won card is never overdue', () => {
    expect(cardsIn(cards, { view: 'all', owner: 'o2' }, w)).toHaveLength(1);
    expect(cardsIn(cards, { view: 'all', value: 'none' }, w)).toHaveLength(1);
    expect(cardsIn(cards, { view: 'all', due: 'overdue' }, w).map((c) => c.id)).toEqual([cards[0]!.id]);
    expect(cardsIn(cards, { view: 'large', due: 'month' }, w)).toHaveLength(2);
  });
  it('an address says the filters and reads back the same; what it does not know is left out', () => {
    const f = { view: 'large', owner: 'o1', due: 'month' } as const;
    const q = Object.fromEntries(new URL(`http://x${boardHref('made_up', f)}`).searchParams);
    expect(readFilters(q)).toEqual({ ...f, partner: undefined, value: undefined });
    expect(readFilters({ view: 'odd', due: 'odd' })).toMatchObject({ view: 'all', due: undefined });
  });
});

describe('moving a card', () => {
  const b = board();
  const to = (key: string) => b.stages.find((s) => s.key === key)!;
  const none = { lost: false, note: false, award: false, ticket: false };
  it('forward asks nothing, back asks why, Lost asks its reason and never why it went back', () => {
    expect(moveAsks(b, card('lead'), to('won'))).toEqual(none);
    expect(moveAsks(b, card('proposal'), to('lead'))).toEqual({ ...none, note: true });
    expect(moveAsks(b, card('proposal'), to('lost'))).toEqual({ ...none, lost: true });
    expect(moveAsks(b, card('lost'), to('won'))).toEqual({ ...none, note: true });
  });
  it('a tender asks what was awarded once it passes the award', () => {
    const t = board({
      base: 'tender',
      stages: [stage('lead', 'submitted'), stage('contacted', 'awarded'), stage('won', 'signed')],
    });
    const c = card('lead');
    expect(moveAsks(t, c, t.stages[2]!).award).toBe(true);
    expect(moveAsks(t, { ...c, awarded_value_sar: 5 }, t.stages[2]!).award).toBe(false);
  });
});

describe("a card's form", () => {
  const b = board();
  it('sends only what was changed, an added field under its own name', () => {
    const was = { title: 'A', value: '1,000', due: '', people: '' };
    expect(cardChanges(b.fields, was, was)).toEqual({});
    expect(cardChanges(b.fields, was, { ...was, value: '610,000', people: '12', due: '2027-01-05' })).toEqual({
      value: 610000,
      due: '2027-01-05',
      fields: { people: 12 },
    });
    expect(cardChanges(b.fields, was, { ...was, value: '' })).toEqual({ value: null });
    expect(cardChanges(b.fields, was, { ...was, value: 'many' })).toBeNull();
  });
  it('reads a number as it is typed and writes it with its thousands apart', () => {
    expect([typedNumber('610,000'), typedNumber(''), typedNumber('-1'), typedNumber('a')]).toEqual([
      610000,
      null,
      undefined,
      undefined,
    ]);
    expect(fieldValue(card('lead', 610000), b.fields[2]!)).toBe('610,000');
  });
});

describe('Edit board', () => {
  it('a stage with cards, or one the app needs, is held; an empty one is not', () => {
    const f = boardForm(board({ stages: [stage('a', 'open', { cards: 2 }), stage('b'), stage('won', 'won')] }));
    expect(f.stages.map(stageHeld)).toEqual(['cards', null, 'meaning']);
  });
  it('a row moves to where it is put, and nowhere outside the list', () => {
    expect(moved(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moved(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
  it('says what is missing, and a name in one language stands for both', () => {
    const f = boardForm(board());
    expect(boardProblem(f, 'deal')).toBeNull();
    expect(boardProblem({ ...f, name_en: ' ', name_ar: '' }, 'deal')).toBe('name');
    expect(boardProblem({ ...f, prefix: 'T1' }, 'deal')).toBe('prefix');
    const row = { ref: 'new-1', name_en: '', name_ar: '', shown: true, cards: 0, meaning: 'open' as const };
    expect(boardProblem({ ...f, stages: [...f.stages, row] }, 'deal')).toBe('stage_name');
    const list = { ref: 'new-2', name_en: 'Kind', name_ar: '', kind: 'list' as const, built_in: false, shown: true };
    expect(boardProblem({ ...f, fields: [...f.fields, { ...list, options: [] }] }, 'deal')).toBe('options');
    const w = boardWrites({ ...f, stages: [{ ...row, name_ar: 'متابعة' }] }, 'deal');
    expect(w.stages[0]).toMatchObject({ ref: 'new-1', name_en: 'متابعة', name_ar: 'متابعة' });
  });
});
