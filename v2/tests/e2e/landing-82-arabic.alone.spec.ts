/**
 * Landing 82 (V731 to V734) in Arabic, wide and on a phone: whose a figure is, the closed set-up with its way back, the
 * one appraisal header and the plain names of the History. It runs alone (Arabic is one setting for everyone).
 * Every value is made up. Sabotage: tests/sabotage/landing-82-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, sideways, staffAs } from './support/landing-34';
import { seedVision } from './support/landing-74';

test('Arabic: whose figure, the way back, one header and plain history words', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const seed = await seedVision(page, browser);
  const head = await staffAs('head');
  try {
    await withArabicOn(seed.admin.id, 'made up: Landing 82 in Arabic', async () => {
      await readsArabic(seed.member.id);
      await readsArabic(head.id);
      const m = await signedInAs(browser, seed.member);
      const h = await signedInAs(browser, head);
      for (const size of [DESKTOP, PHONE]) {
        const mp = m.page;
        await mp.setViewportSize(size);
        await mp.goto('/kpis/achievements');
        await hydrated(mp);
        await expect(mp.locator('html')).toHaveAttribute('dir', 'rtl');
        await expect(mp.locator('[data-whose]'), 'whose it is, in Arabic').toHaveText('· فريقي');
        expect(await sideways(mp)).toBeLessThanOrEqual(0);
        await mp.goto('/reports/vision');
        await hydrated(mp);
        await expect(mp.locator('[data-vision-block="department_year"] [data-whose]')).toHaveText('إدارتي');
        await mp.goto('/appraisal/setup');
        await hydrated(mp);
        await expect(mp.locator('main')).toContainText('إعداد تقييم الأداء');
        await expect(mp.locator('main [data-no-access-back]')).toHaveText('العودة إلى تقييمي');
        await mp.goto('/appraisal/scoring');
        await hydrated(mp);
        await expect(mp.locator('main h1')).toHaveText(['تقييم الأداء']);
        await expect(mp.locator('[data-appraisal-who]')).not.toContainText('تقييم');
        expect(await sideways(mp)).toBeLessThanOrEqual(0);
        await h.page.setViewportSize(size);
        await h.page.goto('/activity');
        await hydrated(h.page);
        await h.page.locator('[data-activity-filters]').getByLabel('ماذا', { exact: true }).click();
        await expect(
          h.page.getByRole('option').filter({ hasText: /^رقم تعريف أو كود$/ }),
          'an identifier in plain Arabic',
        ).toHaveCount(1);
        await h.page.keyboard.press('Escape');
        expect(await sideways(h.page)).toBeLessThanOrEqual(0);
      }
      await m.context.close();
      await h.context.close();
    });
  } finally {
    await seed.close();
  }
});
