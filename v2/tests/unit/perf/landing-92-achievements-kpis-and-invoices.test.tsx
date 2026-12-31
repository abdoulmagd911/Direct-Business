/**
 * Landing 92 (V591 to V594): the marks and lines the screens draw. An achievement out of the KPIs says so in the list;
 * the invoice picker offers sales only; a KPI's linked revenue stands beside its actual, once, and only when there is
 * some. The database decides who reads it (ACH-17, ACH-18). Every value is made up.
 * Sabotages: tests/sabotage/landing-92.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { invoiceHitsOf, linkedOf, type LinkedRevenue } from '../../../src/modules/perf/invoices';
import type { PaceAnswer, PaceRow } from '../../../src/modules/perf/pace';
import type { AchievementRow } from '../../../src/modules/perf/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/reports/kpi-pace',
  useSearchParams: () => new URLSearchParams(),
}));
const { KpiPace } = await import('../../../src/modules/perf/screens/KpiPace');
const { Marks } = await import('../../../src/modules/perf/screens/AchievementList');
const { AchievementInvoices } = await import('../../../src/modules/perf/screens/AchievementInvoices');

const draw = (el: ReactElement, locale: 'en' | 'ar' = 'en') =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
      {el}
    </NextIntlClientProvider>,
  );
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const kpi = (over: Partial<PaceRow>): PaceRow =>
  ({
    id: 'k1:count',
    plan_id: 'p1',
    category_id: 'c1',
    code: 'CONTRACT',
    name_en: 'Made-up contracts',
    name_ar: 'عقود تجريبية',
    measure: 'count',
    department_id: 'd',
    department_en: 'Made up',
    department_ar: 'تجريبية',
    target: 4,
    actual: 1,
    pace: 50,
    status: 'behind',
    unit: null,
    direction: null,
    result: null,
    can_type: false,
    reason_needed: false,
    responsible: null,
    daily: [],
    initiatives: [],
    ...over,
  }) as PaceRow;
const pace = (rows: PaceRow[]): PaceAnswer =>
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
    counts: { on_track: 0, at_risk: 0, behind: rows.length },
    rows,
  }) as unknown as PaceAnswer;
const linked: LinkedRevenue[] = [{ plan_id: 'p1', category_id: 'c1', invoices: 3, revenue: 1500, provisional: true }];

describe('an achievement and the KPIs', () => {
  it('says that it is out of the KPIs, and says nothing when it counts', () => {
    const mark = (counts_for_kpi?: boolean) => words(draw(<Marks row={{ counts_for_kpi } as AchievementRow} />));
    expect(mark(false)).toContain('Not in KPIs');
    expect(mark(true)).not.toContain('KPI');
    expect(mark(undefined), 'an answer from before the change reads as counting').not.toContain('KPI');
  });

  it('a KPI shows the revenue of its linked invoices once, beside an actual that stays its own', () => {
    const rows = [kpi({}), kpi({ id: 'k1:value', measure: 'value', target: 9000, actual: 3000 })];
    const html = draw(<KpiPace answer={pace(rows)} month="2026-11" linked={linked} />);
    expect(html.match(/data-pace-linked/g)).toHaveLength(1);
    expect(words(html)).toContain('Revenue of 3 linked invoices (SAR) 1,500 Provisional');
    expect(html).toMatch(/data-pace-actual="true"><a [^>]*>1</);
  });

  it('no linked invoice, or no Finance, says nothing about money', () => {
    expect(draw(<KpiPace answer={pace([kpi({})])} month="2026-11" linked={[]} />)).not.toContain('data-pace-linked');
    expect(draw(<KpiPace answer={pace([kpi({})])} month="2026-11" />)).not.toContain('data-pace-linked');
    expect(linkedOf(linked, { plan_id: 'p2', category_id: 'c1' })).toBeNull();
  });
});

describe('the invoices of an achievement', () => {
  it('offers sales only, each as what it is', () => {
    const hit = { invoice_id: 'i1', ref: 'TEST-1', source: 'manual', kind: 'standalone', customer_name: 'Made Up Co' };
    expect(
      invoiceHitsOf([
        hit,
        { ...hit, invoice_id: 'i2', kind: 'credit_note' },
        { ...hit, invoice_id: 'i3', kind: 'wallet_topup' },
        { ...hit, invoice_id: 'i4', source: 'import', kind: 'transaction', total_sar: 987654 },
        { ...hit, invoice_id: 'i5', source: 'elsewhere' },
      ]),
    ).toEqual([
      { invoice_id: 'i1', ref: 'TEST-1', source: 'manual', customer_name: 'Made Up Co', created_on: null },
      { invoice_id: 'i4', ref: 'TEST-1', source: 'import', customer_name: 'Made Up Co', created_on: null },
    ]);
    expect(invoiceHitsOf({ error: 'x' })).toEqual([]);
  });

  it('says what each earned, or why nothing', () => {
    const base = { created_on: '2026-11-04', provisional: false, revenue: null };
    const html = (locale: 'en' | 'ar', canEdit = false) =>
      draw(
        <AchievementInvoices
          id="a1"
          canEdit={canEdit}
          invoices={[
            { ...base, id: '1', ref: 'TEST-1', pay_state: 'paid', counted: true, revenue: 300, provisional: true },
            { ...base, id: '2', ref: 'TEST-2', pay_state: 'pending', counted: false },
            { ...base, id: '3', ref: 'TEST-3', pay_state: 'paid', counted: false },
          ]}
        />,
        locale,
      );
    expect(words(html('en'))).toMatch(
      /TEST-1 .*Revenue \(SAR\) 300 Provisional TEST-2 .*Not paid TEST-3 .*Not counted/,
    );
    expect(words(html('ar'))).toMatch(/TEST-1 .*الإيراد \(ريال\) 300 مبدئي TEST-2 .*غير مدفوعة TEST-3 .*غير محتسبة/);
    expect(html('en')).not.toContain('data-invoice-remove');
    expect(html('en', true)).toContain('data-invoice-remove');
  });

  it('that could not be read are never an empty list', () => {
    const html = words(draw(<AchievementInvoices id="a1" canEdit={false} invoices={null} />));
    expect(html).not.toContain('No invoice linked');
  });
});
