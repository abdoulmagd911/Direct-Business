/**
 * Landing 95 (tracker row 80; V780), after its review: the categories a paste may name are those of the report chosen
 * last, whatever order the answers come in; an answer that never comes is said as that, never as a year without a plan;
 * a KPI typed each month is not offered, because one such row would refuse the whole paste. Every value is made up.
 * Sabotage: tests/sabotage/landing-95.mjs.
 * @vitest-environment jsdom
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { Category } from '../../../src/modules/perf/types';
import type { SourceReport } from '../../../src/ui/grid/source';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type Grid = { choices: { key: string }[]; onSourceChange: (s: SourceReport) => void };
type Call = { year: number; answer: (rows: Category[]) => void; fail: (e: Error) => void };
const seen = vi.hoisted(() => ({ grid: null as unknown, calls: [] as unknown[] }));
const grid = () => seen.grid as Grid;
const calls = () => seen.calls as Call[];
const useMe = () => ({
  person: { id: 'p1', team_id: 't1', department_id: 'd1' },
  capabilities: [],
  levels: { kpis: 'own', 'settings.performance': 'full' },
});
vi.mock('@/core/auth/me-context', () => ({ useMe, useMaybeMe: useMe }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('@/ui/grid/PastWorkGrid', () => ({
  PastWorkGrid: (p: unknown) => {
    seen.grid = p;
    return null;
  },
}));
vi.mock('@/core/db/rpc', () => ({
  rpc: (_name: string, args: { p_year: number }) =>
    new Promise((answer, fail) => seen.calls.push({ year: args.p_year, answer, fail })),
}));
const { PastAchievements } = await import('../../../src/modules/perf/screens/PastAchievements');

const category = (code: string, more: Partial<Category> = {}) =>
  ({ id: code, code, active: true, name_en: code, name_ar: code, ...more }) as Category;
const ORG = { departments: [{ id: 'd1', name_en: 'Made-up Sales', name_ar: 'مبيعات مختلقة' }], people: [] };
const open = async (categories: Category[] | null) => {
  const el = document.createElement('div');
  await act(async () =>
    createRoot(el).render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
        <PastAchievements
          categories={categories}
          year={2026}
          org={ORG as unknown as Parameters<typeof PastAchievements>[0]['org']}
        />
      </NextIntlClientProvider>,
    ),
  );
  return el;
};
const choose = (period: string) => act(async () => grid().onSourceChange({ kind: 'commercial_quarterly', period }));
const keys = () => grid().choices.map((c) => c.key);

describe('the categories a paste may name', () => {
  beforeEach(() => {
    seen.calls = [];
  });
  it('keeps the categories of the report chosen last, whichever year answers last', async () => {
    await open([category('Y2026')]);
    await choose('2025-Q1');
    await choose('2026-Q1');
    expect(calls().map((c) => c.year)).toEqual([2025, 2026]);
    await act(async () => calls()[1]!.answer([category('Y2026')]));
    await act(async () => calls()[0]!.answer([category('Y2025')]));
    expect(keys()).toEqual(['Y2026']);
  });
  it('says the same when the page opens on a read that failed, and reads again', async () => {
    const el = await open(null);
    expect(el.querySelector('[data-no-categories]'), 'a failed first read is not a year without a plan').toBeNull();
    const again = [...el.querySelectorAll('button')].find((b) => b.textContent === en.common.tryAgain)!;
    await act(async () => again.click());
    await act(async () => calls()[0]!.answer([category('Y2026')]));
    expect(keys()).toEqual(['Y2026']);
  });
  it('says the categories could not be loaded, offers no plan to open, and reads again', async () => {
    const el = await open([category('Y2026')]);
    await choose('2025-Q1');
    await act(async () => calls()[0]!.fail(new Error('offline')));
    expect(el.textContent).toContain('The categories could not be loaded');
    expect(el.textContent).not.toContain('Open the 2025 plan');
    await act(async () => [...el.querySelectorAll('button')].find((b) => b.textContent === 'Try again')!.click());
    await act(async () => calls()[1]!.answer([category('Y2025')]));
    expect(keys()).toEqual(['Y2025']);
    expect(el.textContent).not.toContain('could not be loaded');
  });
  it('offers no KPI that is typed each month', async () => {
    await open([category('AWARD'), category('UPTIME', { kpi_source: 'typed' })]);
    expect(keys()).toEqual(['AWARD']);
  });
});
