/**
 * Landing 75 (V673) — the Career view in Arabic, wide and on a phone. It runs alone (Arabic is one setting for
 * everyone), under the Arabic specs' one database lock (support/arabic.ts); the person reads Arabic because they saved
 * it. The page is right to left, the person, blocks and items go by their Arabic names, digits stay Western, and nothing
 * scrolls sideways. Every value is made up.
 * With L75_SHOTS set to a folder, each view is saved there as a picture (for the builder's own look; nothing reads it).
 * Sabotage: tests/sabotage/landing-75-e2e.mjs.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { seedCareer } from './support/landing-75';

const SHOTS = process.env.L75_SHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

test('Arabic: the Career view reads right to left, wide and on a phone', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const seed = await seedCareer(page, browser);
  try {
    await withArabicOn(seed.admin.id, 'made up: the Career view in Arabic', async () => {
      await readsArabic(seed.member.id);
      const { context, page: mp } = await signedInAs(browser, seed.member, '/kpis/career');
      await mp.setViewportSize(DESKTOP);
      await hydrated(mp);
      await expect(mp.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(mp.getByRole('heading', { level: 1 })).toContainText('عضو تجريبي');
      await expect(mp.locator('[data-career-block="cycles"] h2'), 'a block goes by its Arabic name').toHaveText(
        'الدورات',
      );
      await expect(mp.locator('[data-career-strength]').first()).toContainText('شركاء جدد تجريبي');
      await expect(mp.locator('[data-career-cycle] [data-career-pct]'), 'digits stay Western').toHaveText('77.5%');
      const lefts = await mp
        .locator('[data-career-block="cycles"], [data-career-block="strengths"]')
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
      expect(lefts[0]!, 'the cycles stand at the right, the strengths at the left').toBeGreaterThan(lefts[1]!);
      expect(await sideways(mp), 'nothing scrolls sideways at 1440 px').toBeLessThanOrEqual(0);
      await shot(mp, 'arabic-1440');
      await mp.setViewportSize(PHONE);
      await mp.goto('/kpis/career');
      await hydrated(mp);
      expect(await sideways(mp), 'nothing scrolls sideways at 375 px').toBeLessThanOrEqual(0);
      await shot(mp, 'arabic-375');
      await context.close();
    });
  } finally {
    await seed.close();
  }
});
