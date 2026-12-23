/**
 * Landing 78 — the Overview and Arrange blocks in Arabic, wide and on a phone. It runs alone (Arabic is one setting
 * for everyone), under the Arabic specs' one database lock (support/arabic.ts). Right to left, Arabic words, Western
 * digits, nothing sideways. Every value is made up.
 * Sabotage: tests/sabotage/landing-78-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, signedInAdmin, signedInAs, tag } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { seedTeam, shot } from './support/landing-78';

test('Arabic: the Overview and Arrange read right to left, wide and on a phone', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const { admin } = await signedInAdmin(page);
  const { manager } = await seedTeam(tag());
  await withArabicOn(admin.id, 'made up: the Overview in Arabic', async () => {
    await readsArabic(manager.id);
    const m = await signedInAs(browser, manager, '/overview');
    const mp = m.page;
    await hydrated(mp);
    await expect(mp.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(mp.locator('[data-banner-line]')).toContainText('سنة التقييم \u206620');
    const today = mp.locator('[data-overview-block="today"]');
    await expect(today.getByRole('heading', { name: 'اليوم' })).toBeVisible();
    await expect(today.locator('[data-overview-tile="due_today"]')).toHaveText('2');
    await expect(mp.locator('[data-overview-block="waits"]')).toContainText('بانتظاري');
    // the first block of a pair stands at the right
    const [a, b] = await Promise.all([today.boundingBox(), mp.locator('[data-overview-block="waits"]').boundingBox()]);
    expect(a!.x, 'the first block is at the right').toBeGreaterThan(b!.x);
    expect(await sideways(mp)).toBeLessThanOrEqual(0);
    await shot(mp, 'arabic-team-1440');
    await mp.goto('/overview/arrange?view=team');
    await expect(mp.getByRole('heading', { level: 1, name: 'ترتيب الأقسام' })).toBeVisible();
    expect(await sideways(mp)).toBeLessThanOrEqual(0);
    await shot(mp, 'arabic-arrange-1440');
    await mp.setViewportSize(PHONE);
    for (const [path, name] of [
      ['/overview?view=team', 'arabic-team-375'],
      ['/overview/arrange?view=team', 'arabic-arrange-375'],
    ] as const) {
      await mp.goto(path);
      await hydrated(mp);
      expect(await sideways(mp), path).toBeLessThanOrEqual(0);
      await shot(mp, name);
    }
    await m.context.close();
  });
});
