/**
 * Row 32 (V513, V847 to V849): an address of a module that is off says "switched off", for every page of it and for no
 * other; an admin is led to the switch, everyone else to the start page; the logo never leads to a closed My day; and the
 * core has no switch. What is off is the database's to say (`modules_off`). Sabotage: tests/sabotage/landing-99-modules.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import ar from '../../../messages/ar.json';
import type { Me } from '@/core/auth/me';
import { MeProvider } from '@/core/auth/me-context';
import { modules } from '@/core/registry';
import { homeOf, offPageAt, pageOff, switchOf } from '@/core/registry/switches';
import { SwitchedOff } from '@/ui/shell/SwitchedOff';

let path = '/tasks';
vi.mock('next/navigation', () => ({
  usePathname: () => path,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const meWith = (off: string[], admin = false) =>
  ({ modules_off: off, levels: {}, person: { role: { is_admin: admin } } }) as unknown as Me;
const draw = (at: string, me: Me, locale: 'en' | 'ar' = 'en') => {
  path = at;
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
      <MeProvider me={me}>
        <SwitchedOff>
          <p>the page</p>
        </SwitchedOff>
      </MeProvider>
    </NextIntlClientProvider>,
  );
};

describe('the switches', () => {
  it('gives every module but the core a switch', () => {
    const withPages = modules.filter((m) => (m.pages ?? []).some((p) => !p.key.startsWith('settings.')));
    expect([...new Set(withPages.map((m) => switchOf(m.key)).filter(Boolean))].sort()).toEqual([
      'appraisal',
      'codes',
      'finance',
      'my_day',
      'overview',
      'perf',
      'pipeline',
      'projects',
      'reports',
      'tasks',
      'vision',
    ]);
    for (const core of ['partners', 'org', 'settings']) expect(switchOf(core), core).toBeNull();
  });

  it.each([
    ['/tasks', 'tasks'],
    ['/tasks/TSK-2026-0001', 'tasks'],
    ['/finance/invoice/1', 'finance'],
    ['/kpis/career', 'appraisal'],
    ['/kpis/achievements/1', 'perf'],
    ['/achievements', 'perf'],
    ['/reports/summary', 'perf'],
    ['/reports/kpi-pace', 'perf'],
    ['/settings/performance/1', 'perf'],
    ['/reports/vision', 'vision'],
    ['/reports/1', 'reports'],
  ])('%s goes with %s, and with no other module', (at, key) => {
    const all = [...new Set(modules.map((m) => switchOf(m.key)).filter((k): k is string => !!k))];
    for (const k of all) expect(offPageAt(meWith([k]), at)?.switch ?? null, k).toBe(k === key ? k : null);
  });

  it.each([
    '/partners/1',
    '/suppliers',
    '/files',
    '/activity',
    '/profile',
    '/settings/finance',
    '/settings/performance',
    '/settings/modules',
    '/tasksx',
  ])('%s stays open whatever is off', (at) => {
    expect(offPageAt(meWith(modules.map((m) => m.key)), at)).toBeNull();
  });

  it('says which pages of a person are switched off, never a Settings page or the core', () => {
    const me = meWith(['appraisal', 'finance', 'partners']);
    expect(['appraisal', 'career', 'finance'].map((p) => pageOff(me, p))).toEqual([true, true, true]);
    expect(['kpis', 'partners', 'settings.finance', 'tasks'].map((p) => pageOff(me, p))).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('leads the logo to the start page while My day is off', () => {
    expect(homeOf(meWith([]))).toBe('/my-day');
    expect(homeOf(meWith(['my_day']))).toBe('/');
  });
});

describe('an address of a module that is off', () => {
  it('says so to a member, with the way back, and draws nothing of the page', () => {
    const html = draw('/finance/new', meWith(['finance']));
    expect(html).toContain('Finance is switched off for now. Nothing in it was deleted.');
    expect(html).toMatch(/href="\/"[^>]*>Go to the start page/);
    expect(html).not.toContain('the page</p>');
  });
  it('leads an admin to the switch', () => {
    expect(draw('/finance', meWith(['finance'], true))).toMatch(/href="\/settings\/modules"[^>]*>Open Modules/);
  });
  it('says it in Arabic', () => {
    expect(draw('/finance', meWith(['finance']), 'ar')).toContain('صفحة المالية متوقفة حاليًا');
  });
  it('leaves every other page alone', () => {
    expect(draw('/partners', meWith(['finance']))).toBe('<p>the page</p>');
  });
});
