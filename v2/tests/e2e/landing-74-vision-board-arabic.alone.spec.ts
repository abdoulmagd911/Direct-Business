/**
 * Landing 74 (V672) — the Vision board in Arabic, wide and on a phone. It runs alone (Arabic is one setting for
 * everyone), under the Arabic specs' one database lock (support/arabic.ts); the person reads Arabic because they saved
 * it. The page is right to left, the columns and blocks go by their Arabic names, digits stay Western, and nothing
 * scrolls sideways. Every value is made up.
 * With L74_SHOTS set to a folder, each view is saved there as a picture (for the builder's own look; nothing reads it).
 * Sabotage: tests/sabotage/landing-74-e2e.mjs.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, signedInAs } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { seedVision } from './support/landing-74';

const SHOTS = process.env.L74_SHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

test('Arabic: the Vision board reads right to left, wide and on a phone', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const seed = await seedVision(page, browser);
  try {
    await withArabicOn(seed.admin.id, 'made up: the Vision board in Arabic', async () => {
      await readsArabic(seed.member.id);
      const { context, page: mp } = await signedInAs(browser, seed.member, '/reports/vision');
      await expect(mp.locator('html')).toHaveAttribute('dir', 'rtl');
      const first = mp.locator('[data-vision-column="column_appraisal"]');
      await expect(first.getByRole('heading', { level: 2 }), 'a column goes by its Arabic name').toHaveText('شخصي');
      await expect(first.locator('[data-vision-kpi]').first()).toContainText('شركاء جدد تجريبي');
      await expect(first.locator('[data-vision-pct]').first(), 'digits stay Western').toHaveText('62%');
      const lefts = await mp
        .locator('[data-vision-column]')
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
      expect(lefts[0]!, 'the first column stands at the right').toBeGreaterThan(lefts[1]!);
      expect(await sideways(mp), 'nothing scrolls sideways at 1440 px').toBeLessThanOrEqual(0);
      await shot(mp, 'arabic-1440');
      await mp.setViewportSize(PHONE);
      await mp.goto('/reports/vision');
      await hydrated(mp);
      await mp.getByRole('tab', { name: 'الإدارة' }).click();
      await expect(mp.locator('[data-vision-column="column_department"]')).toBeVisible();
      expect(await sideways(mp), 'nothing scrolls sideways at 375 px').toBeLessThanOrEqual(0);
      await shot(mp, 'arabic-375');
      await context.close();
    });
  } finally {
    await seed.close();
  }
});
