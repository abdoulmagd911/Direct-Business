// @vitest-environment jsdom
// Landing 62f (V572, V362): a typed KPI says how many months are typed and that it may still change, on a report's sheet
// and in its files; the Overview marks Finance figures whose cost is not known yet. Values are made up.
// Sabotage: tests/sabotage/landing-62f.mjs.
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import type { BlockData } from '../../../src/modules/overview/types';
import { csvOf, outlineOf, type Speak } from '../../../src/modules/reports/export/outline';
import { deck } from '../../../src/modules/reports/export/pptx';
import type { IndicatorRow, KpiRow, Report, Section } from '../../../src/modules/reports/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/overview',
}));
const { Sheet } = await import('../../../src/modules/reports/screens/Sheet');
const { Overview } = await import('../../../src/modules/overview/screens/Overview');

const kpi: KpiRow = {
  code: 'SAT',
  measure: 'typed',
  name_en: 'Made-up satisfaction',
  name_ar: 'رضا تجريبي',
  unit: 'percent',
  person_id: null,
  measured: 2,
  months: 3,
  provisional: true,
  target: 90,
  actual: 85,
  pace: 94,
  status: 'on_track',
};
const indicator: IndicatorRow = {
  name_en: kpi.name_en,
  name_ar: kpi.name_ar,
  unit: kpi.unit,
  measured: 2,
  months: 3,
  provisional: true,
  target: 90,
  actual: 85,
  pace: 94,
  status: 'on_track',
  id: 'i',
  source: 'kpi_count',
  percent: true,
  finance: false,
  hidden: false,
};
const report = (rows: { kpis?: KpiRow[]; indicators?: IndicatorRow[] }): Report => ({
  id: 'r',
  version: 1,
  status: 'issued',
  from: '2026-10-01',
  to: '2026-12-31',
  year: 2026,
  year_start: '2026-01-01',
  due_on: '2027-01-05',
  number: 'RPT-2026-015',
  issued_on: '2027-01-03',
  issued_by: 'p',
  person_id: 'p',
  kind: {
    id: 'k',
    name_en: 'Quarterly',
    name_ar: 'ربعي',
    months: 3,
    follows: 'department',
    due_day: 5,
    pdf: true,
    pptx: true,
    csv: true,
    english: true,
    arabic: true,
    shown: true,
    version: 1,
  },
  can_write: false,
  ended: true,
  next_number: null,
  edition: 1,
  reason: null,
  corrects: null,
  replaced_by: null,
  correction: null,
  can_correct: false,
  since: null,
  sections: [
    ...(rows.kpis ? [{ id: 'a', type: 'kpi_pace', data: { rows: rows.kpis } }] : []),
    ...(rows.indicators ? [{ id: 'b', type: 'plan_indicators', data: { rows: rows.indicators } }] : []),
  ].map((s) => ({ name_en: null, name_ar: null, page: null, closed: false, ...s }) as unknown as Section),
});
const files = (r: Report, locale: 'en' | 'ar' = 'en') => {
  const t = createTranslator({
    locale,
    messages: locale === 'ar' ? ar : en,
    namespace: 'pages.numberedReports' as never,
  }) as unknown as Speak;
  const o = outlineOf(r, locale, t, () => 'Test Person');
  return {
    csv: csvOf(o),
    slides: deck(o)
      .map((f) => f.text)
      .join(''),
  };
};

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});
const show = (ui: ReactElement) => {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() =>
    root!.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
        {ui}
      </NextIntlClientProvider>,
    ),
  );
  return host;
};

describe('a report says what a typed figure misses', () => {
  const both = report({ kpis: [kpi], indicators: [indicator] });
  it('on its sheet, beside the KPI and the indicator', () => {
    const notes = [...show(<Sheet report={both} names={{}} />).querySelectorAll('[data-report-typed-note]')];
    expect(notes.map((n) => n.textContent)).toEqual(Array(2).fill('2 of 3 months typed · Provisional'));
  });

  it('and in its files, in both languages', () => {
    const said = 'Made-up satisfaction · 2 of 3 months typed · Provisional';
    expect(files(both).csv.split(said)).toHaveLength(3);
    expect(files(both).slides).toContain(said);
    expect(files(both, 'ar').csv).toContain('رضا تجريبي · أُدخلت نتائج 2 من 3 أشهر · مبدئي');
  });

  it('and beside money whose cost is not all known, in every file and both languages', () => {
    const money: IndicatorRow = {
      ...indicator,
      unit: null,
      measured: null,
      months: null,
      name_en: null,
      name_ar: null,
      source: 'profit',
      percent: false,
      finance: true,
    };
    const r = report({ indicators: [money, { ...money, id: 'j', source: 'bookings', provisional: undefined }] });
    const notes = [...show(<Sheet report={r} names={{}} />).querySelectorAll('[data-report-typed-note]')];
    expect(notes.map((n) => n.textContent)).toEqual(['Provisional']);
    expect(files(r).csv).toContain('"Profit (SAR) · Provisional"');
    expect(files(r).slides).toContain('Profit (SAR) · Provisional');
    expect(files(r, 'ar').csv).toContain('· مبدئي"');
  });

  it('and nothing when every month is typed and Final, or when the KPI is counted, or issued before', () => {
    const final = { ...kpi, measured: 3, provisional: false };
    const counted: KpiRow = { ...kpi, measure: 'count', unit: null, measured: null, months: null, provisional: null };
    const old: KpiRow = { ...counted };
    for (const k of ['unit', 'measured', 'months', 'provisional'] as const) delete old[k];
    for (const row of [final, counted, old]) {
      expect(files(report({ kpis: [row] })).csv).toContain('"Made-up satisfaction"');
      expect(
        show(<Sheet report={report({ kpis: [row] })} names={{}} />).querySelector('[data-report-typed-note]'),
      ).toBeNull();
      act(() => root?.unmount());
    }
  });
});

describe('the Overview marks what may still change', () => {
  const overview = (read: BlockData) =>
    show(
      <Overview
        layout={{
          view: 'team',
          scope: 'person',
          role_id: null,
          source: 'start',
          saved: false,
          can_team: false,
          can_share: false,
          roles: [],
          blocks: [],
        }}
        blocks={[
          {
            block: {
              kind: read.kind,
              name_en: null,
              name_ar: null,
              width: 'half',
              rows: 5,
              shown: true,
              version: null,
            },
            read,
          },
        ]}
        asked={{ view: 'team', year: 2026, quarter: 4, appraisal: 2026 }}
        today="2026-11-18"
        levels={{ finance: 'view', kpis: 'view' }}
      />,
    );
  const money = { from: '2026-11-01', to: '2026-11-18', revenue: 400, cost: 300, profit: 100 };

  it('Finance is Provisional while a cost is not known, and not when every cost is', () => {
    expect(
      overview({ kind: 'finance', data: { ...money, provisional: { units: 1 } } }).querySelector(
        '[data-overview-provisional]',
      )?.textContent,
    ).toBe('Provisional');
    act(() => root?.unmount());
    const known = overview({ kind: 'finance', data: { ...money, provisional: { units: 0 } } });
    expect(known.querySelector('[data-overview-tile="cost"]')).not.toBeNull();
    expect(known.querySelector('[data-overview-provisional]')).toBeNull();
  });

  it('and so is a typed KPI', () => {
    const c = overview({
      kind: 'kpi_pace',
      data: {
        year: 2026,
        quarter: 4,
        from: '2026-10-01',
        to: '2026-12-31',
        years: [2026],
        counts: { on_track: 1, at_risk: 0, behind: 0 },
        rows: [{ ...kpi, id: 'x', name_en: 'Made-up satisfaction' }],
      },
    });
    expect(c.querySelector('[data-overview-typed-provisional]')?.textContent).toBe('Provisional');
  });
});
