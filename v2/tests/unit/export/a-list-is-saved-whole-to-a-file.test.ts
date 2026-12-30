import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/core/db/rpc', () => ({ rpc: (...a: unknown[]) => rpc(...a) }));

import { createTranslator } from 'next-intl';
import { csvCell, csvText, readToEnd, sheetOf } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import { formatStoredDate } from '@/core/i18n/format';
import { codesView, sortCodes } from '@/modules/codes/state';
import type { CodeRow } from '@/modules/codes/types';
import { ledgerRowsToCsv } from '@/modules/finance/ledger';
import type { LedgerReport } from '@/modules/finance/types';
import { partnersSheet } from '@/modules/partners/export';
import { emptyFilters } from '@/modules/partners/list/filters';
import { filterOf, apiFilter, hrefOf } from '@/modules/perf/types';
import { activitySheet, readLog } from '@/modules/settings/activity-export';
import { tasksSheet } from '@/modules/tasks/export';
import type { HistoryRow } from '@/ui/record/history';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';

// V800: every list saves to a file with every row it holds, past any page's cap. Every name is made up (rule 7).

const words = (locale: 'en' | 'ar'): SheetWords => {
  const t = createTranslator({ locale, messages: (locale === 'ar' ? ar : en) as never }) as unknown as SheetWords['t'];
  return {
    t,
    locale,
    head: (key) => t(`export.cols.${key}`),
    yes: (on) => (on === null || on === undefined ? '' : t(on ? 'common.yes' : 'common.no')),
    date: (v) => (v ? (formatStoredDate(v, locale) ?? v) : ''),
    pick: (e, a) => (locale === 'ar' && a ? a : (e ?? '')),
  };
};
const ORG = { departments: [], teams: [], roles: [], people: [{ id: 'p1', full_name_en: 'Sara Test' }] };
type Page = { p_limit: number; p_offset: number };
/** A database list with a cap of its own, as the real ones have. */
const listOf =
  <T>(all: T[], cap: number) =>
  (a: Page) => ({ total: all.length, rows: all.slice(a.p_offset, a.p_offset + Math.min(a.p_limit, cap)) });

beforeEach(() => {
  rpc.mockReset();
});

describe('a list read to its end', () => {
  const ids = Array.from({ length: 1001 }, (_, i) => ({ id: `r${i}` }));
  it('holds all 1,001 rows', async () => {
    const read = listOf(ids, 200);
    const got = await readToEnd(
      async (p_limit, p_offset) => read({ p_limit, p_offset }),
      200,
      (r) => r.id,
    );
    expect(got).toHaveLength(1001);
    expect(got.at(-1)!.id).toBe('r1000');
  });
  it('is read once more when a row moved between two pages, and refused when it still does not add up', async () => {
    let calls = 0;
    const slips = (always: boolean) => async (limit: number, offset: number) => {
      calls += 1;
      const slip = offset === 200 && (always || calls < 7) ? 1 : 0;
      return { total: 1001, rows: ids.slice(offset - slip, offset + limit - slip) };
    };
    expect(await readToEnd(slips(false), 200, (r) => r.id)).toHaveLength(1001);
    await expect(readToEnd(slips(true), 200, (r) => r.id)).rejects.toThrow('export.incomplete');
  });
  it('is an empty file, not an error, when there is nothing', async () => {
    expect(
      await readToEnd(
        async () => ({ total: 0, rows: [] as { id: string }[] }),
        200,
        (r) => r.id,
      ),
    ).toEqual([]);
  });
});

describe('the file', () => {
  it('opens as Arabic, keeps numbers as numbers and formulas as text', () => {
    const s = sheetOf<{ a: string; n: number | null }>(
      [
        ['الاسم', (r) => r.a],
        ['n', (r) => r.n],
      ],
      [
        { a: '=1+1', n: -12.5 },
        { a: 'say "hi"', n: null },
      ],
    );
    expect(csvText([s.heads, ...s.rows])).toBe('\uFEFF"الاسم","n"\r\n"\'=1+1",-12.5\r\n"say ""hi""",""');
    expect(csvCell(undefined)).toBe('""');
  });
  it('has the same column words in both languages', () => {
    expect(Object.keys(ar.export.cols)).toEqual(Object.keys(en.export.cols));
    for (const lang of [en, ar]) for (const w of Object.values(lang.export.cols)) expect(w.trim()).not.toBe('');
  });
});

describe('Tasks', () => {
  const task = (i: number, past = false) => ({
    id: `t${past}${i}`,
    number: `TSK-${i}`,
    title: `Task ${i}`,
    owner_id: i % 2 ? 'p1' : 'gone',
    partner_id: 'c1',
    helpers: [],
    past_work: past,
    open_action_items: 1,
    action_items_total: 3,
    work_type: 'client',
    priority: null,
    due_on: '2026-12-24',
  });
  const view = {
    filters: { scope: 'my_work' },
    me: 'p1',
    today: '2026-12-24',
    priorities: [],
    seesProjects: false,
  } as unknown as Parameters<typeof tasksSheet>[2];
  beforeEach(() => {
    const live = listOf(
      Array.from({ length: 1001 }, (_, i) => task(i)),
      200,
    );
    const past = listOf([task(1, true)], 200);
    const partners = listOf([{ id: 'c1', trade_name_en: 'Test Co', trade_name_ar: 'شركة تجربة' }], 500);
    rpc.mockImplementation(async (fn: string, a: Page & { p_filter?: { past_work?: boolean; scope?: string } }) => {
      if (fn === 'org') return ORG;
      if (fn === 'partners') return partners(a);
      if (a.p_filter?.scope === 'my_work') return listOf([task(7)], 200)(a);
      return a.p_filter?.past_work ? past(a) : live(a);
    });
  });
  it('everything is every task and the past work, with names in the reader’s language', async () => {
    const s = await tasksSheet(words('ar'), true, view);
    expect(s.rows).toHaveLength(1002);
    const col = (name: string) => s.heads.indexOf(name);
    expect(s.rows[1]![col('الشريك')]).toBe('شركة تجربة');
    expect(s.rows[1]![col('الخطوات المنجزة')]).toBe(2);
    expect(s.rows[0]![col('المسؤول')]).toBe('غير ظاهر لك');
    expect(new Set(s.heads).size).toBe(s.heads.length);
  });
  it('this view is what its filters keep', async () => {
    const s = await tasksSheet(words('en'), false, view);
    expect(s.rows.map((r) => r[0])).toEqual(['TSK-7']);
  });
});

describe('Partners', () => {
  it('everything takes the archived ones too, whatever filter is on', async () => {
    rpc.mockImplementation(async (fn: string) => (fn === 'org' ? ORG : { total: 0, rows: [] }));
    const view = {
      side: 'client' as const,
      filters: { ...emptyFilters(), q: 'x' },
      types: [],
      tiers: [],
      priorities: [],
    };
    await partnersSheet(words('en'), true, view);
    await partnersSheet(words('en'), false, view);
    const asked = rpc.mock.calls.filter(([fn]) => fn === 'partners').map(([, a]) => a.p_filters);
    expect(asked).toEqual([
      { side: 'client', include_archived: true },
      { side: 'client', q: 'x' },
    ]);
  });
});

describe('Activity', () => {
  const log = Array.from({ length: 1001 }, (_, i) => ({
    request_id: `q${String(i).padStart(4, '0')}`,
    // all in one moment: only the second half of the cursor tells them apart
    at: '2026-12-24T00:00:00Z',
    actor_id: 'p1',
    kind: 'ui',
    undone_by: i ? null : 'p1',
    reason: null,
    changes: [{ entity: 'task', action: 'update', fields: ['title'], before: { title: 'A' }, after: { title: 'B' } }],
  })) as unknown as HistoryRow[];
  it('reads the whole log and says each change before and after', async () => {
    rpc.mockImplementation(async (_: string, a: { p_before_id?: string; p_limit: number }) =>
      log.filter((r) => !a.p_before_id || r.request_id > a.p_before_id).slice(0, a.p_limit),
    );
    const rows = await readLog({});
    expect(rows).toHaveLength(1001);
    const s = activitySheet(words('en'), rows.slice(0, 1), {
      person: () => 'Sara Test',
      entity: () => 'Task',
      value: (_r, _f, v) => String(v),
    });
    expect(s.rows[0]!.slice(1)).toEqual([
      'Sara Test',
      'In the app',
      'Task',
      'Changed',
      'Title',
      'Title: A',
      'Title: B',
      null,
      'Yes',
    ]);
  });
});

describe('Discount codes', () => {
  const code = (c: string, d: number | null, p: string | null) =>
    ({ id: c, code: c, total_discount: d, total_collected: d === null ? null : 100 - d, partner_name: p }) as CodeRow;
  const rows = [code('B', 5, 'Zed'), code('A', null, null), code('C', 9, 'Abc')];
  it('sort by what is chosen, with nothing known last', () => {
    const order = (by: Parameters<typeof sortCodes>[1]) =>
      sortCodes(rows, by)
        .map((r) => r.code)
        .join('');
    expect([order('discount'), order('collected'), order('code'), order('partner')]).toEqual([
      'CBA',
      'BCA',
      'ABC',
      'CBA',
    ]);
  });
  it('a saved view that no longer makes sense opens the list as it is', () => {
    expect(codesView({ state: 'gone', sort: 4, q: null })).toEqual({ state: 'all', q: '', sort: 'discount' });
  });
});

describe('Achievements', () => {
  it('the open saved view stands in the address and narrows nothing', () => {
    const f = filterOf({ mine: '1', view: 'v1' });
    expect(hrefOf(f)).toBe('/kpis/achievements?mine=1&view=v1');
    expect(apiFilter(f)).toEqual({ scope: 'mine' });
  });
});

describe('the Finance ledger’s file', () => {
  it('keeps a name that looks like a formula as text and an amount below zero as a number', () => {
    const head = Object.fromEntries(
      [
        'created',
        'company',
        'transaction',
        'invoice',
        'kind',
        'source',
        'revenue',
        'cost',
        'profit',
        'dpin',
        'flags',
        'total',
      ].map((k) => [k, k]),
    ) as Parameters<typeof ledgerRowsToCsv>[1];
    const report = {
      rows: [{ created_on: '2026-12-01', partner_id: 'c1', revenue: -500, cost: null, profit: -500, flags: [] }],
      totals: { revenue: -500, cost: null, profit: -500 },
    } as unknown as LedgerReport;
    const row = ledgerRowsToCsv(report, head, () => '=HYPERLINK(1)').split('\n')[1]!;
    expect(row).toContain("'=HYPERLINK(1)");
    expect(row).toContain(',-500,,-500,');
  });
});
