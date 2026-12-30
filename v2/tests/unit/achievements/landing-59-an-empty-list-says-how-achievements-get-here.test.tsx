/**
 * Landing 59 (the review of 26 Nov, item 3: "Achievements — I do not see any achievements"): an empty list says how an
 * achievement gets here and that finishing a task does not log one by itself; a reader who cannot log is told what it
 * takes; the filters that narrow the list are named in words; and a device switched into a TEST person says whose view
 * this is. Nothing changes what is read or who may see it. Every value is made up.
 * Sabotage: tests/sabotage/landing-59.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { AchievementList } from '../../../src/modules/perf/screens/AchievementList';
import {
  viewingAsName,
  type AchievementPage,
  type AchievementRow,
  type Category,
  type ListFilter,
} from '../../../src/modules/perf/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const row = {
  id: '00000000-0000-4000-8000-000000000001',
  number: 'ACH-2026-0001',
  category: 'AWARD',
  category_en: 'Awards',
  category_ar: 'جوائز',
  parent_category: null,
  title: 'Made-up award',
  deal_value: null,
  owner_id: null,
  happened_on: '2026-09-01',
  line_en: 'Made-up award',
  line_ar: 'جائزة',
  draft: false,
  backfilled: false,
  needs_owner: false,
  no_evidence: false,
  moved: false,
  logged_late: false,
} as unknown as AchievementRow;

const CATS = [{ code: 'AWARD', parent_id: null, name_en: 'Awards', name_ar: 'جوائز' }] as unknown as Category[];

const html = (
  o: {
    rows?: AchievementRow[];
    filter?: ListFilter;
    canLog?: boolean;
    viewingAs?: string | null;
    lang?: 'en' | 'ar';
  } = {},
) => {
  const rows = o.rows ?? [];
  const page: AchievementPage = { rows, total: rows.length, more: false };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={o.lang ?? 'en'} messages={o.lang === 'ar' ? ar : en}>
      <AchievementList
        page={page}
        filter={o.filter ?? {}}
        categories={CATS}
        people={{}}
        canLog={o.canLog ?? true}
        viewingAs={o.viewingAs ?? null}
      />
    </NextIntlClientProvider>,
  );
};

describe('an empty list says how an achievement gets here', () => {
  it('names the three ways in, and that finishing a task logs none by itself', () => {
    const h = html();
    expect(h).toContain('No achievements yet');
    expect(h).toContain('data-achievements-how');
    expect(h).toContain('How an achievement gets here');
    expect(h).toContain('A person logs it with Log achievement, at the top of this page.');
    expect(h).toContain('Or opens a done task and picks Log achievement from its ⋯ menu.');
    expect(h).toContain('Work from before the app went live is added in');
    expect(h).toMatch(
      /<a(?=[^>]*href="\/kpis\/achievements\/past")(?=[^>]*data-achievements-how-past)[^>]*>Add past work</,
    );
    expect(h).toContain('Finishing a task does not log an achievement by itself.');
  });

  it('tells a reader who cannot log what it takes, and only that reader', () => {
    expect(html({ canLog: false })).toContain(
      'You can read achievements here; logging one needs Own or Full on Achievements in People &amp; access.',
    );
    expect(html({ canLog: true })).not.toContain('data-achievements-how-read-only');
  });

  it('is not shown once there is an achievement, nor when a filter emptied the list', () => {
    expect(html({ rows: [row] })).not.toContain('data-achievements-how');
    const filtered = html({ filter: { mine: true } });
    expect(filtered).toContain('No achievements match these filters');
    expect(filtered).not.toContain('data-achievements-how');
  });
});

describe('the filters that narrow the list are named in words', () => {
  it('names every one that is on, the category by its name and the month in full', () => {
    const h = html({
      filter: { category: 'AWARD', mine: true, month: '2026-09', backfilled: true, past: true, needsOwner: true },
    });
    expect(h).toMatch(
      /data-achievements-active-filters[^>]*>Showing only: Awards · Mine · September 2026 · Added later · Past work · Nobody Responsible</,
    );
  });

  it('names them over a list that has rows too', () => {
    expect(html({ rows: [row], filter: { mine: true } })).toMatch(
      /data-achievements-active-filters[^>]*>Showing only: Mine</,
    );
  });

  it('says nothing when no filter is on — the sort alone filters nothing out', () => {
    expect(html()).not.toContain('data-achievements-active-filters');
    expect(html({ rows: [row], filter: { sort: 'title' } })).not.toContain('data-achievements-active-filters');
  });
});

describe('a device switched into a TEST person says whose view this is', () => {
  it('names the TEST person, empty list or not', () => {
    for (const rows of [[], [row]]) {
      expect(html({ rows, viewingAs: 'TEST Member' })).toMatch(
        /data-achievements-viewing-as[^>]*>You are switched into TEST Member: this list is what TEST Member may see\.</,
      );
    }
    expect(html()).not.toContain('data-achievements-viewing-as');
  });

  it("takes the name only while switched, in the reader's language", () => {
    const person = { full_name_en: 'TEST Member', full_name_ar: 'عضو تجريبي' };
    const switched = { test_switch: { by_id: 'o1' }, person };
    expect(viewingAsName(switched, 'en')).toBe('TEST Member');
    expect(viewingAsName(switched, 'ar')).toBe('عضو تجريبي');
    expect(viewingAsName({ ...switched, person: { ...person, full_name_ar: null } }, 'ar')).toBe('TEST Member');
    expect(viewingAsName({ test_switch: null, person }, 'en')).toBeNull();
    expect(viewingAsName({ person }, 'en')).toBeNull();
  });
});

describe('Arabic has every new line', () => {
  it('renders the empty list, the filters and the switch line in Arabic', () => {
    const h = html({ lang: 'ar', canLog: false, viewingAs: 'عضو تجريبي' });
    expect(h).toContain('كيف يصل الإنجاز إلى هنا');
    expect(h).toContain('إنهاء مهمة لا يسجّل إنجازًا من تلقاء نفسه.');
    expect(h).toContain('أنت داخل حساب عضو تجريبي');
    expect(h).toContain('data-achievements-how-read-only');
    expect(html({ lang: 'ar', rows: [row], filter: { mine: true } })).toContain('المعروض فقط:');
  });
});
