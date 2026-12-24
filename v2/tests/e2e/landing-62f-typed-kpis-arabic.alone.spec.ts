/**
 * Landing 62f in Arabic — a typed KPI on KPI pace, its form and the plan, right to left with Western digits, at 1440 px and
 * at 375 px, with nothing scrolling sideways. It runs alone (Arabic is one setting for everyone). Every value is made up.
 * Sabotage: tests/sabotage/landing-62f-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { DESKTOP, hydrated, PHONE, sideways } from './support/landing-34';
import { adminOfNewDepartment, cardOf, planInForce, riyadhToday, shot } from './support/landing-62f';
import { callAs, signIn } from './support/stack';

test('Arabic: a typed KPI reads right to left, wide and on a phone', async ({ page }) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(20_000);
  const { admin, deptId } = await adminOfNewDepartment();
  await page.setViewportSize(DESKTOP);
  await signIn(page, admin.email, '/settings/performance');
  const planId = await planInForce(page, deptId);
  const ok = async (fn: string, args: Record<string, unknown>) => {
    const r = await callAs(page.context(), fn, args);
    expect(r.status, `${fn}: ${JSON.stringify(r.body)}`).toBe(200);
    return r.body;
  };
  const cats = (await ok('achievement_categories', { p_plan: planId })) as { id: string; code: string }[];
  const category = cats.find((c) => c.code === 'PROBLEM')!.id;
  const kpi = { p_plan: planId, p_category: category };
  await ok('kpi_measure_set', {
    ...kpi,
    p_values: { source: 'typed', unit: 'percent', direction: 'lower', combine: 'average' },
  });
  await ok('target_period_set', { ...kpi, p_period: 'year', p_values: { value: 5 } });
  await ok('kpi_result_save', { ...kpi, p_month: `${riyadhToday().slice(0, 7)}-01`, p_values: { value: 10 } });

  await withArabicOn(admin.id, 'made up: typed KPIs in Arabic', async () => {
    await readsArabic(admin.id);
    for (const size of [DESKTOP, PHONE]) {
      await page.setViewportSize(size);
      await page.goto('/reports/kpi-pace');
      await hydrated(page);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      const card = cardOf(page, planId, 'PROBLEM');
      await expect(card.locator('[data-pace-actual]')).toHaveText('10%');
      await expect(card.locator('[data-pace-pct]'), 'twice what it should be is half as good').toHaveText('50%');
      await expect(card.locator('[data-pace-typed]')).toContainText('الأقل أفضل');
      await expect(card.locator('[data-pace-typed]')).toContainText('مبدئي');
      expect(await sideways(page), `nothing scrolls sideways at ${size.width} px`).toBeLessThanOrEqual(0);
      await shot(page, `ar-${size.width}-pace`);
      await card.locator('[data-result-type]').click();
      await expect(page.getByRole('dialog').getByLabel('النتيجة %')).toHaveValue('10');
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await shot(page, `ar-${size.width}-form`);
      await page.goto(`/settings/performance/${planId}`);
      await hydrated(page);
      await expect(page.locator('[data-kpi="PROBLEM"] [data-kpi-how]')).toContainText('يُدخل كل شهر');
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await shot(page, `ar-${size.width}-plan`);
    }
  });
});
