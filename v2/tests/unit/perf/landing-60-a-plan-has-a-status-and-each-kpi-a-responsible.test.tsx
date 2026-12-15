/**
 * Landing 60 — a plan is a draft, in force or closed, and each KPI has a Responsible (the owner's yes, 15 Dec; P5-5).
 * The plan screen shows the status in words with the one button that moves it on (Activate, Close, Reopen), says in a
 * line what the status means for KPI pace, and lists each KPI — each category that has a target — with a place to
 * choose who is Responsible; KPI pace says when a draft plan's targets are left out. The status and the counting are
 * the database's (PCE-04): the screens draw what they were given. Every name and figure is made up.
 * Sabotage: tests/sabotage/landing-60.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import type { PaceAnswer } from '../../../src/modules/perf/pace';
import { PlanDetailScreen } from '../../../src/modules/perf/screens/PlanDetailScreen';
import { inWords } from '../finance/landing-32-fixtures';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
const { KpiPace } = await import('../../../src/modules/perf/screens/KpiPace');

const dept = {
  id: 'd1',
  code: 'x',
  name_en: 'Made-up sales',
  name_ar: 'مبيعات تجريبية',
  head_person_id: null,
  active: true,
  version: 1,
};
const category = (id: string, code: string, en_: string, ar_: string) => ({
  id,
  plan_id: 'p1',
  code,
  name_en: en_,
  name_ar: ar_,
  parent_id: null,
  parent_code: null,
  is_money_link: false,
  has_deal_value: false,
  sets_prospect: false,
  required_ref_system: null,
  line_template_en: `${en_}: {title}`,
  line_template_ar: `${ar_}: {title}`,
  sort: 10,
  active: true,
  version: 1,
});
const categories = [category('c1', 'SIGNED', 'Signed', 'تم التوقيع'), category('c2', 'VISIT', 'Visit', 'زيارة')];
const target = {
  id: 't1',
  plan_id: 'p1',
  category_id: 'c1',
  category_code: 'SIGNED',
  category_name_en: 'Signed',
  category_name_ar: 'تم التوقيع',
  month: '2026-09-01',
  target_count: 5,
  target_value: null,
  achieved_count: 3,
  achieved_value: 0,
  version: 1,
};
const person = (id: string, en_: string, ar_: string) => ({
  id,
  full_name_en: en_,
  full_name_ar: ar_,
  nickname_en: null,
  nickname_ar: null,
  display_name_en: null,
  display_name_ar: null,
  job_title_en: null,
  job_title_ar: null,
  department_id: 'd1',
  team_id: null,
  manager_id: null,
  avatar_color: null,
  avatar_file_id: null,
  account: 'team_member',
});
const people = [person('u1', 'Test Person One', 'شخص تجريبي ١'), person('u2', 'Test Person Two', 'شخص تجريبي ٢')];

const draw = (
  locale: 'en' | 'ar',
  status: string,
  over: { targets?: unknown[]; responsibles?: { category_id: string; person_id: string }[] } = {},
) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={(locale === 'en' ? en : ar) as never} timeZone="Asia/Riyadh">
      <PlanDetailScreen
        plan={{
          id: 'p1',
          department_id: 'd1',
          year: 2026,
          name: 'Made-up sales 2026',
          status,
          categories: 2,
          version: 3,
        }}
        departments={[dept]}
        categories={categories as never}
        targets={(over.targets ?? [target]) as never}
        refSystems={[]}
        people={people as never}
        responsibles={over.responsibles ?? []}
        title="Made-up sales 2026"
      />
    </NextIntlClientProvider>,
  );

describe('The plan screen: its status', () => {
  it('shows a draft in words, says what that means for pace, and offers Activate', () => {
    const html = draw('en', 'draft');
    expect(html).toContain('data-plan-status="draft"');
    expect(html).toContain('Draft');
    expect(html).toContain('A draft: its targets are not counted in KPI pace yet.');
    expect(html).toContain('data-plan-status-button="activate"');
    expect(html).toContain('Activate plan');
  });

  it('shows an active plan and offers Close', () => {
    const html = draw('en', 'active');
    expect(html).toContain('data-plan-status="active"');
    expect(html).toContain('In force: its targets are the KPIs counted in KPI pace.');
    expect(html).toContain('data-plan-status-button="close"');
    expect(html).toContain('Close plan');
    expect(html).not.toContain('data-plan-status-button="activate"');
  });

  it('shows a closed plan and offers Reopen', () => {
    const html = draw('en', 'closed');
    expect(html).toContain('data-plan-status="closed"');
    expect(html).toContain('The year is over: its numbers stay in KPI pace.');
    expect(html).toContain('data-plan-status-button="reopen"');
    expect(html).toContain('Reopen plan');
  });
});

describe('The plan screen: who is Responsible', () => {
  it('lists each KPI — each category with a target — and no other', () => {
    const html = draw('en', 'active');
    expect(html).toContain('data-plan-responsible');
    expect(html).toContain('Responsible for each KPI');
    expect(html).toContain('data-responsible-row="c1"');
    expect(html).not.toContain('data-responsible-row="c2"');
    expect(html).toContain('aria-label="Responsible for Signed"');
  });

  it('says so when there is no KPI yet', () => {
    const html = draw('en', 'active', { targets: [] });
    expect(html).not.toContain('data-responsible-row');
    expect(html).toContain('No KPI yet: add a target first.');
  });
});

describe('The plan screen in Arabic', () => {
  it('reads the status, its buttons and the Responsible in Arabic words', () => {
    const html = draw('ar', 'active');
    expect(html).toContain('>سارية<');
    expect(html).toContain('إغلاق الخطة');
    expect(html).toContain('المسؤول عن كل مؤشر');
    expect(html).toContain('aria-label="المسؤول عن تم التوقيع"');
    expect(draw('ar', 'draft')).toContain('تفعيل الخطة');
    expect(draw('ar', 'closed')).toContain('إعادة فتح الخطة');
  });
});

const pace = (over: Partial<PaceAnswer> = {}): PaceAnswer => ({
  month: '2026-11-01',
  today: '2026-11-25',
  working_days: 22,
  days_passed: 19,
  share: 0.8636,
  bands: { on_track: 90, at_risk: 70 },
  years: [2024, 2025, 2026],
  can_edit: false,
  draft_hidden: 0,
  can_see_projects: true,
  days: [],
  counts: { on_track: 0, at_risk: 0, behind: 0 },
  rows: [],
  ...over,
});
const drawPace = (a: PaceAnswer, locale: 'en' | 'ar' = 'en') =>
  renderToStaticMarkup(inWords(<KpiPace answer={a} month="2026-11" />, locale));

describe('KPI pace: a draft plan is left out, and the page says so', () => {
  it('names the count in the empty month, and offers an admin the way to activate', () => {
    const html = drawPace(pace({ draft_hidden: 2, can_edit: true }));
    expect(html).toContain('No KPI is counted for this month: its targets are in a draft plan (2)');
    expect(html).toContain('Activate the plan');
    expect(html).not.toContain('Set targets');
  });

  it('says nothing about drafts when none was left out', () => {
    const html = drawPace(pace({ draft_hidden: 0, can_edit: true }));
    expect(html).toContain('No KPI has a target for this month yet');
    expect(html).not.toContain('draft plan');
  });

  it('reads in Arabic', () => {
    expect(drawPace(pace({ draft_hidden: 2 }), 'ar')).toContain('أهدافه في خطة مسودة (2)');
  });
});
