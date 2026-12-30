/**
 * Landing 95 (tracker row 80; V780): past achievements are pasted on Achievements. Whoever may log one is offered the
 * page from the list and from its empty state, a reader is not; a refusal names the sheet's own line, not the row's
 * place in the request; rows that may repeat an earlier achievement are named after the save; naming whose work a row
 * is needs Full, and someone in no team is asked for one person. Every value is made up.
 * Sabotage: tests/sabotage/landing-95.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { DbError } from '../../../src/core/db/errors';
import { mayRepeatOf, rowRefused } from '../../../src/modules/perf/backfill';
import type { Category } from '../../../src/modules/perf/types';

const me = vi.hoisted(() => ({ current: { team: 't1' as string | null, kpis: 'own', dept: 'd1', settings: 'none' } }));
const useMe = () => ({
  person: { id: 'p1', team_id: me.current.team, department_id: me.current.dept },
  capabilities: [],
  levels: { kpis: me.current.kpis, 'settings.performance': me.current.settings },
});
vi.mock('@/core/auth/me-context', () => ({ useMe, useMaybeMe: useMe }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const { AchievementList } = await import('../../../src/modules/perf/screens/AchievementList');
const { PastAchievements } = await import('../../../src/modules/perf/screens/PastAchievements');

const render = (node: React.ReactNode, lang: 'en' | 'ar') =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={lang} messages={lang === 'ar' ? ar : en} timeZone="Asia/Riyadh">
      {node}
    </NextIntlClientProvider>,
  );
const list = (canLog: boolean, lang: 'en' | 'ar' = 'en') =>
  render(
    <AchievementList
      page={{ rows: [], total: 0, more: false }}
      filter={{}}
      categories={[]}
      people={{}}
      canLog={canLog}
    />,
    lang,
  );
const AWARD = { id: 'c1', code: 'AWARD', active: true, name_en: 'Awards', name_ar: 'جوائز' } as unknown as Category;
const ORG = {
  departments: [{ id: 'd1', name_en: 'Made-up Sales', name_ar: 'مبيعات مختلقة' }],
  people: [],
} as unknown as Parameters<typeof PastAchievements>[0]['org'];
const page = (o: Partial<typeof me.current> = {}, categories = [AWARD], lang: 'en' | 'ar' = 'en') => {
  me.current = { team: 't1', kpis: 'own', dept: 'd1', settings: 'none', ...o };
  return render(<PastAchievements categories={categories} year={2026} org={ORG} />, lang);
};

describe('the list offers the paste to whoever may log', () => {
  it('has the button, and the empty state leads to it, in both languages', () => {
    const h = list(true);
    expect(h).toMatch(
      /<a(?=[^>]*data-achievements-past)(?=[^>]*href="\/kpis\/achievements\/past")[^>]*>Add past work</,
    );
    expect(h).toMatch(/<a(?=[^>]*data-achievements-how-past)(?=[^>]*href="\/kpis\/achievements\/past")/);
    expect(list(true, 'ar')).toContain('إضافة عمل سابق');
  });
  it('and offers a reader neither', () => {
    expect(list(false)).not.toContain('/kpis/achievements/past');
  });
});

describe('the page', () => {
  it('opens the achievements grid, with no person to pick for a member', () => {
    const h = page();
    expect(h).toContain('data-past-work-grid="achievements"');
    expect(h).not.toContain('data-past-owner');
    expect(page({ team: null }), 'a member in no team pastes their own').not.toContain('data-past-owner');
  });
  it('asks someone with Full and no team for one person', () => {
    expect(page({ team: null, kpis: 'full' })).toContain('data-past-owner');
    expect(page({ kpis: 'full' })).not.toContain('data-past-owner');
  });
  it('says when the year has no plan, and lets only an admin open it', () => {
    expect(page({}, [])).toContain('No categories for Made-up Sales in 2026 yet.');
    expect(page({}, [])).toContain('Ask an admin to open it.');
    expect(page({ settings: 'full' }, [])).toContain('Open the 2026 plan');
    expect(page({}, [], 'ar')).toContain('مبيعات مختلقة');
  });
  it('says when the person has no department', () => {
    expect(page({ dept: '' })).toContain('data-past-no-department');
  });
});

describe('what the database answers', () => {
  it('reads the row a refusal names, and the rest of its detail', () => {
    const said = (detail?: string) => rowRefused(new DbError('RuleBroken', 'achievement.no_plan', detail));
    expect(said('3:2023')).toEqual({ key: 'achievement.no_plan', row: 3, detail: '2023' });
    expect(said('0')).toEqual({ key: 'achievement.no_plan', row: 0, detail: '' });
    expect(said('{"page": "kpis", "level": "full", "row": 2}')?.row).toBe(2);
    expect(said()?.row).toBeNull();
    expect(rowRefused(new Error('offline'))).toBeNull();
  });
  it('names the saved rows that may repeat an earlier achievement', () => {
    const rows = [{ title: 'Made-up award' }, { title: 'Made-up saving' }];
    const matches = [{ id: 'old', number: 'ACH-2025-0001' }];
    expect(mayRepeatOf({ repeats: [{ row: 1, id: 'new', matches }] }, rows)).toEqual([
      { id: 'new', title: 'Made-up saving', earlier: { id: 'old', number: 'ACH-2025-0001' } },
    ]);
    expect(mayRepeatOf(null, rows)).toEqual([]);
  });
});
