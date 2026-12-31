/**
 * Landing 74 (V672) — the Vision board on the screen (boards 22 to 24). It draws the columns and blocks it was given, in
 * their order and by their names in the page's language; a block the reader may not open says so and shows no figure; a
 * list is cut at its row's number of lines; an item with no figure yet reads "—"; a column's link goes to the page behind
 * it, and is absent where the reader may not open that page; only a person who may change the board has the way to do it.
 * In Settings its rows read as names, the hidden ones marked, and a new row starts shown with a first choice made.
 * What a person may read is the database's (VBD-01). Every name and figure is made up.
 * Sabotage: tests/sabotage/landing-74.mjs.
 */
import { createTranslator } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { blankOf, boxesOf } from '../../../src/modules/settings/screens/SchemaEditor';
import { valueText, type Say } from '../../../src/modules/settings/words';
import { columnLink, type VisionAppraisal, type VisionBoard as Board } from '../../../src/modules/vision/types';
import { inWords, parts } from '../finance/landing-32-fixtures';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
const { VisionBoard } = await import('../../../src/modules/vision/screens/VisionBoard');

const kpi = (n: number, actual: number | null) => ({
  id: `k${n}`,
  title_en: `Made-up item ${n}`,
  title_ar: `بند تجريبي ${n}`,
  target: 100,
  actual,
  pct: actual,
});
const board = (over: Partial<Board> = {}): Board => ({
  month: '2026-11-01',
  today: '2026-11-25',
  can_edit: false,
  columns: [
    {
      type: 'column_appraisal',
      title_en: 'Made-up first',
      title_ar: 'أول تجريبي',
      blocks: [
        { type: 'personal_kpis', title_en: 'Made-up items', title_ar: 'بنود', rows: 2 },
        { type: 'evidence', title_en: 'Made-up evidence', title_ar: 'أدلة تجريبية', rows: 5 },
      ],
    },
    {
      type: 'column_work',
      title_en: 'Made-up second',
      title_ar: 'ثان تجريبي',
      blocks: [{ type: 'my_tasks', title_en: 'Made-up tasks', title_ar: 'مهام', rows: 5 }],
    },
    {
      type: 'column_department',
      title_en: 'Made-up third',
      title_ar: 'ثالث تجريبي',
      blocks: [{ type: 'department_year', title_en: 'Made-up year', title_ar: 'عام', rows: 5 }],
    },
  ],
  appraisal: {
    allowed: true,
    id: 'a1',
    step: 'self',
    cycle: '2026-27',
    counted: 7,
    not_counted: 3,
    kpis: [kpi(1, 62), kpi(2, null), kpi(3, 91)],
  },
  tasks: { allowed: true, open: 12, due_today: 4, done_month: 31 },
  achievements: null,
  plan: { allowed: true, year: 2026, status: 'active' },
  pace: null,
  year: { allowed: true, achievements: 58, tasks: { open: 23, done_month: 47 } },
  links: { appraisal: true, tasks: true, kpi_pace: true },
  ...over,
});
const draw = (b: Board, locale: 'en' | 'ar' = 'en') => renderToStaticMarkup(inWords(<VisionBoard board={b} />, locale));

describe('the Vision board', () => {
  it('draws the columns and blocks it was given, in order, by their names', () => {
    const html = draw(board());
    expect([...html.matchAll(/data-vision-column="(\w+)"/g)].map((m) => m[1])).toEqual([
      'column_appraisal',
      'column_work',
      'column_department',
    ]);
    expect([...html.matchAll(/data-vision-block="(\w+)"/g)].map((m) => m[1])).toEqual([
      'personal_kpis',
      'evidence',
      'my_tasks',
      'department_year',
    ]);
    expect(html).toContain('November 2026');
    expect(html).toContain('Made-up evidence');
    expect(html).toContain('7 counted · 3 not counted');
    const arabic = draw(board(), 'ar');
    expect(arabic).toContain('أدلة تجريبية');
    expect(arabic).not.toContain('Made-up evidence');
  });

  it('says the step of the appraisal by the name its cycle gave it', () => {
    const step_name = { title_en: 'Made-up talk', title_ar: 'حديث تجريبي' };
    const own = board().appraisal as VisionAppraisal;
    expect(draw(board()), 'as it starts').toContain('>Self<');
    const renamed = board({ appraisal: { ...own, step_name } });
    expect(draw(renamed), 'renamed').toContain('Made-up talk');
    expect(draw(renamed, 'ar')).toContain('حديث تجريبي');
  });

  it('cuts a list at its row’s number of lines, and a figure not entered reads as a dash', () => {
    const html = draw(board());
    expect(parts(html, 'data-vision-kpi')).toHaveLength(2);
    expect([...html.matchAll(/data-vision-pct="true">([^<]*)</g)].map((m) => m[1])).toEqual(['62%', '—']);
  });

  it('says a block is not theirs, and shows no figure in it', () => {
    const html = draw(board({ appraisal: { allowed: false }, tasks: { allowed: false } }));
    expect(html).not.toContain('data-vision-tile="open"');
    expect(html).not.toContain('data-vision-pct');
    expect(html).toContain('Made-up tasks');
  });

  it('gives a column the link to its page, and none where the reader may not open it', () => {
    expect(columnLink(board(), 'column_appraisal')).toBe('/appraisal/a1');
    expect(columnLink(board(), 'column_work')).toBe('/tasks');
    expect(columnLink(board(), 'column_department')).toBe('/reports/kpi-pace');
    expect(columnLink(board(), 'column_plain')).toBeNull();
    const html = draw(board({ links: { appraisal: false, tasks: true, kpi_pace: false } }));
    expect([...html.matchAll(/data-vision-open="(\w+)"/g)].map((m) => m[1])).toEqual(['column_work']);
  });

  it('gives the way to change it only to a person who may', () => {
    expect(draw(board())).not.toContain('data-vision-edit');
    expect(draw(board({ can_edit: true }))).toContain('href="/settings/performance#setting-vision.board"');
  });

  it('says so when nothing is shown', () => {
    expect(draw(board({ columns: [] }))).toContain(en.pages.vision.nothingShown);
  });
});

describe('the Vision board in Settings', () => {
  const rows = [
    { type: 'column_work', title_en: 'Made-up one', title_ar: 'واحد', rows: 5, shown: true },
    { type: 'my_tasks', title_en: 'Made-up two', title_ar: 'اثنان', rows: 5, shown: false },
  ];
  const say = (locale: 'en' | 'ar') =>
    createTranslator({ locale, messages: locale === 'ar' ? ar : en }) as unknown as Say;

  it('reads as the names of its rows, a hidden one marked', () => {
    expect(valueText(say('en'), 'vision.board', rows)).toBe('Made-up one · Made-up two (hidden)');
    expect(valueText(say('ar'), 'vision.board', rows, undefined, 'ar')).toContain('واحد · ');
  });

  it('the boxes of a row read what it is, its names, then the rest, whatever order the database gave', () => {
    const text = { type: 'string' } as const;
    const given = { rows: { type: 'integer' }, type: text, shown: { type: 'boolean' }, title_ar: text, title_en: text };
    expect(boxesOf(given as never).map(([k]) => k)).toEqual(['type', 'title_en', 'title_ar', 'rows', 'shown']);
  });

  it('a new row starts shown, with its first choice made and its number empty', () => {
    expect(blankOf({ type: 'boolean' })).toBe(true);
    expect(blankOf({ type: 'string', enum: ['first', 'second'] })).toBe('first');
    expect(blankOf({ type: 'integer' })).toBeNull();
    expect(blankOf({ type: 'string' })).toBe('');
  });
});
