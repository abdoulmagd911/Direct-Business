/**
 * The walk of KPIs, achievements and appraisal (31 Dec 2026): a KPI's actual opens the achievements it counts (V861);
 * an invoice number on an achievement opens the invoice (V862); an Undo refused by the admin route says why. Which
 * achievements a reader gets is the database's rule (ACH-21). Every value is made up.
 * Sabotages: tests/sabotage/walk-group-4-links.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { DbError } from '../../../src/core/db/errors';
import type { AchievementInvoice } from '../../../src/modules/perf/invoices';
import type { PaceAnswer, PaceRow } from '../../../src/modules/perf/pace';
import { apiFilter, filterOf, hrefOf } from '../../../src/modules/perf/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/reports/kpi-pace',
  useSearchParams: () => new URLSearchParams(),
}));
const rpc = vi.fn();
vi.mock('@/core/db/rpc', () => ({ rpc: (...a: unknown[]) => rpc(...a) }));
const toast = vi.hoisted(() => ({ done: vi.fn(), failed: vi.fn(), working: vi.fn(), dismiss: vi.fn() }));
vi.mock('@/ui/Toast', () => ({ toast }));
const { command } = await import('../../../src/core/commands/command');
const { KpiPace } = await import('../../../src/modules/perf/screens/KpiPace');
const { AchievementInvoices } = await import('../../../src/modules/perf/screens/AchievementInvoices');
const { undoRequest, restoreRecord } = await import('../../../src/core/commands/undo');

const draw = (el: ReactElement, locale: 'en' | 'ar' = 'en') =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
      {el}
    </NextIntlClientProvider>,
  ).replaceAll('&amp;', '&');

const PLAN = '11111111-2222-4333-8444-555555555555';
const kpi = (over: Partial<PaceRow>): PaceRow =>
  ({
    id: 'k1:count',
    plan_id: PLAN,
    category_id: 'c1',
    code: 'CONTRACT',
    name_en: 'Made-up contracts',
    name_ar: 'عقود تجريبية',
    measure: 'count',
    department_id: 'd',
    department_en: 'Made up',
    department_ar: 'تجريبية',
    target: 4,
    actual: 2,
    pace: 50,
    status: 'behind',
    responsible: null,
    daily: [],
    initiatives: [],
    ...over,
  }) as PaceRow;
const pace = (row: PaceRow): PaceAnswer =>
  ({
    month: '2026-11-01',
    today: '2026-11-25',
    working_days: 22,
    days_passed: 19,
    share: 0.86,
    years: [2026],
    can_edit: false,
    can_see_projects: false,
    draft_hidden: 0,
    days: [{ day: '2026-11-01', working: true, share: 1 }],
    counts: { on_track: 0, at_risk: 0, behind: 1 },
    rows: [row],
  }) as unknown as PaceAnswer;
const link = (row: Partial<PaceRow>, locale: 'en' | 'ar' = 'en') =>
  /<a [^>]*data-pace-achievements[^>]*>/.exec(draw(<KpiPace answer={pace(kpi(row))} month="2026-11" />, locale))?.[0];

describe('the achievements behind a KPI', () => {
  it('open from its actual, for its category, month and plan', () => {
    for (const row of [{}, { measure: 'value' as const, actual: 3000 }])
      expect(link(row)).toContain(`href="/kpis/achievements?category=CONTRACT&month=2026-11&plan=${PLAN}"`);
    expect(link({})).toContain('aria-label="2, open the achievements counted in Made-up contracts"');
    expect(link({}, 'ar')).toContain('عرض الإنجازات المحتسبة في عقود تجريبية');
  });

  it('are not offered where there are none: a typed result, or nothing yet', () => {
    expect(link({ measure: 'typed', direction: 'higher', result: null })).toBeUndefined();
    expect(link({ actual: 0 })).toBeUndefined();
  });

  it('are asked of the database by the plan in the address, and only by a real one', () => {
    const f = filterOf({ category: 'CONTRACT', month: '2026-11', plan: PLAN });
    expect(apiFilter(f)).toEqual({ category: 'CONTRACT', month: '2026-11', kpi_plan: PLAN });
    expect(filterOf(Object.fromEntries(new URL(hrefOf(f), 'http://x').searchParams))).toEqual(f);
    expect(apiFilter(filterOf({ plan: 'anything' }))).toEqual({});
  });
});

describe('an invoice number on an achievement', () => {
  it('opens the invoice in the Ledger, on its own day', () => {
    const row = (over: Partial<AchievementInvoice>): AchievementInvoice => ({
      id: '1',
      ref: 'TEST-1',
      created_on: '2026-11-04',
      pay_state: 'paid',
      counted: true,
      revenue: 300,
      provisional: false,
      ...over,
    });
    const html = draw(
      <AchievementInvoices
        id="a1"
        canEdit={false}
        invoices={[row({}), row({ id: '2', ref: 'TEST-2', pay_state: 'pending', counted: false })]}
      />,
    );
    const day = '/finance?period=custom&from=2026-11-04&to=2026-11-04';
    expect(html).toMatch(new RegExp(`<a [^>]*href="${day.replace('?', '\\?')}#finance-ledger"[^>]*><bdi>TEST-1<`));
    expect(html).toMatch(
      new RegExp(`<a [^>]*href="${day.replace('?', '\\?')}#finance-ledger-waiting"[^>]*><bdi>TEST-2<`),
    );
  });
});

describe('an Undo or a Restore the admin route refuses', () => {
  // the route's own answer (adminRoute): the refusal sits under `error`
  const error = { kind: 'RuleBroken', key: 'list.in_use', detail: '1' };
  const refuse = () => vi.stubGlobal('fetch', async () => Response.json({ ok: false, error }, { status: 422 }));
  afterEach(() => vi.unstubAllGlobals());

  it('says why from the toast of the change just made', async () => {
    refuse();
    const failed = vi.fn((key: string, detail: string) => `${key}: ${detail}`);
    await command({ done: 'Added', undo: 'Undo', undone: 'Undone', failed, has: () => true }, async () => ({
      request_id: 'r1',
    }));
    await toast.done.mock.calls[0]![1].undo.onUndo();
    expect(failed).toHaveBeenCalledWith(expect.stringContaining('list.in_use'), '1');
    expect(toast.failed).toHaveBeenCalledTimes(1);
  });

  it('keeps the detail its sentence names, from a record and from Recently deleted', async () => {
    refuse();
    rpc.mockRejectedValueOnce(new DbError('RuleBroken', 'undo.via_admin_route'));
    await expect(undoRequest('r1')).rejects.toMatchObject(error);
    rpc.mockRejectedValueOnce(new DbError('RuleBroken', 'restore.via_admin_route'));
    await expect(restoreRecord('finance.commission_kind', 'k1')).rejects.toMatchObject(error);
  });
});
