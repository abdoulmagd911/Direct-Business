/**
 * Landing 78 — the Overview's own rules, without a browser: the two calendars (the department's January to December in
 * quarters, the appraisal's 1 April to 31 March, V713), what the address may ask for, and how blocks are moved, hidden
 * and dropped before they are saved (V711). Every value is made up. Sabotage: tests/sabotage/landing-78.mjs.
 */
import { describe, expect, it } from 'vitest';
import {
  appraisalLabel,
  appraisalYearOf,
  askedOf,
  changeBlock,
  dropBlock,
  hrefOf,
  inOrder,
  moveBlock,
  quarterOf,
  type Block,
} from '../../../src/modules/overview/types';

const TODAY = '2026-12-23';
const block = (kind: string, shown = true): Block => ({
  kind,
  name_en: null,
  name_ar: null,
  width: 'half',
  rows: 5,
  shown,
  version: null,
});
const kinds = (blocks: Block[]) => blocks.map((b) => `${b.kind}${b.shown ? '' : ' (hidden)'}`);

describe('the two calendars (V713)', () => {
  it('a department quarter is three months of the calendar year', () => {
    expect(quarterOf('2026-01-01')).toEqual({ year: 2026, quarter: 1 });
    expect(quarterOf('2026-03-31')).toEqual({ year: 2026, quarter: 1 });
    expect(quarterOf('2026-04-01')).toEqual({ year: 2026, quarter: 2 });
    expect(quarterOf(TODAY)).toEqual({ year: 2026, quarter: 4 });
  });

  it('an appraisal year starts on 1 April and is named by both its years', () => {
    expect(appraisalYearOf('2026-03-31')).toBe(2025);
    expect(appraisalYearOf('2026-04-01')).toBe(2026);
    expect(appraisalYearOf('2027-01-01')).toBe(2026);
    expect(appraisalLabel(2026)).toBe('2026-27');
    expect(appraisalLabel(2099)).toBe('2099-00');
  });
});

describe('the address', () => {
  it('opens on the team, this quarter and this appraisal year for someone who sees the team', () => {
    expect(askedOf({}, true, TODAY)).toEqual({ view: 'team', year: 2026, quarter: 4, appraisal: 2026 });
  });

  it('never opens the team for someone who does not see it, whatever the address says', () => {
    expect(askedOf({ view: 'team' }, false, TODAY).view).toBe('me');
  });

  it('keeps what it is asked and falls back to today where it is asked nonsense', () => {
    const asked = { view: 'me', year: 2025, quarter: 2, appraisal: 2024 } as const;
    const url = new URL(hrefOf(asked), 'http://x.test');
    expect(askedOf(Object.fromEntries(url.searchParams), true, TODAY)).toEqual(asked);
    expect(askedOf({ year: '1999', q: '7', appraisal: ['2025'] }, true, TODAY)).toEqual({
      view: 'team',
      year: 2026,
      quarter: 4,
      appraisal: 2026,
    });
  });
});

describe('arranging blocks (V711)', () => {
  const all = [block('a'), block('b'), block('x', false), block('c'), block('y', false)];

  it('lists the shown ones first, then the hidden, each in its order', () => {
    expect(kinds(inOrder(all))).toEqual(['a', 'b', 'c', 'x (hidden)', 'y (hidden)']);
  });

  it('moves one step among its own side and stops at the end of it', () => {
    expect(kinds(moveBlock(all, 'c', -1)).slice(0, 3)).toEqual(['a', 'c', 'b']);
    expect(kinds(moveBlock(all, 'c', 1)), 'the last shown one does not slip into the hidden').toEqual(
      kinds(inOrder(all)),
    );
    expect(kinds(moveBlock(all, 'x', -1))).toEqual(kinds(inOrder(all)));
  });

  it('a dropped block takes the place, and the side, of the one it is dropped on', () => {
    expect(kinds(dropBlock(all, 'c', 'a'))).toEqual(['c', 'a', 'b', 'x (hidden)', 'y (hidden)']);
    expect(kinds(dropBlock(all, 'y', 'b'))).toEqual(['a', 'y', 'b', 'c', 'x (hidden)']);
    expect(kinds(dropBlock(all, 'a', 'x'))).toContain('a (hidden)');
  });

  it('a hidden block goes to the hidden ones and keeps everything else about it', () => {
    const next = changeBlock(all, 'a', { shown: false });
    expect(kinds(next)).toEqual(['b', 'c', 'a (hidden)', 'x (hidden)', 'y (hidden)']);
    expect(all[0]!.shown, 'the list it was given is untouched').toBe(true);
  });
});
