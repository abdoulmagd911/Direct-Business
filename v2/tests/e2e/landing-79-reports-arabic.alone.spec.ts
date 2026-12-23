/**
 * Landing 79 — the numbered reports with the whole app in Arabic, wide and on a phone: the list, a report, New report
 * and the set-up. It runs alone (Arabic is one setting for everyone), under the Arabic specs' one database lock. Right
 * to left, Arabic words, Western digits, nothing sideways. Every value is made up.
 * Sabotage: tests/sabotage/landing-79-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, signedInAdmin, signedInAs, tag } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { seedTeam, shot } from './support/landing-78';

test('Arabic: the reports read right to left, wide and on a phone', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const { admin } = await signedInAdmin(page);
  const { manager } = await seedTeam(tag());
  await withArabicOn(admin.id, 'made up: the reports in Arabic', async () => {
    await readsArabic(manager.id);
    const m = await signedInAs(browser, manager, '/reports');
    const mp = m.page;
    await hydrated(mp);
    await expect(mp.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(mp.getByRole('heading', { level: 1, name: 'التقارير المصدرة' })).toBeVisible();
    await mp.getByRole('button', { name: 'تقرير جديد' }).click();
    await mp.getByRole('button', { name: 'بدء التقرير' }).click();
    await expect(mp).toHaveURL(/\/reports\/[0-9a-f-]{36}$/);
    await hydrated(mp);
    const url = mp.url();
    await expect(mp.locator('[data-report-section="results"]')).toContainText('الإيرادات');
    await expect(mp.locator('[data-report-section="next_targets"]')).toContainText('الشهر القادم');
    // the sheet stands at the right of its cards, and the month is written with Western digits
    const [sheet, facts] = await Promise.all([
      mp.locator('[data-report-sheet]').boundingBox(),
      mp.locator('[data-report-facts]').boundingBox(),
    ]);
    expect(sheet!.x, 'the sheet is at the right').toBeGreaterThan(facts!.x);
    await expect(mp.locator('[data-day-heading]')).toHaveText(/20\d\d/);
    await shot(mp, 'r-ar-report-1440');
    await mp.goto('/reports');
    await shot(mp, 'r-ar-list-1440');
    await mp.setViewportSize(PHONE);
    for (const [path, name] of [
      ['/reports', 'r-ar-list-375'],
      [url, 'r-ar-report-375'],
      ['/reports/summary', 'r-ar-summary-375'],
    ] as const) {
      await mp.goto(path);
      await hydrated(mp);
      expect(await sideways(mp), path).toBeLessThanOrEqual(0);
      await shot(mp, name);
    }
    await m.context.close();
  });
});
