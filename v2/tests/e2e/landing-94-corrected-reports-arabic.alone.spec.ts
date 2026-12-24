/**
 * Landing 94 — a corrected report with the whole app in Arabic, wide and on a phone. It runs alone (Arabic is one setting
 * for everyone), under the Arabic specs' one database lock. Right to left, Arabic words, Western digits, nothing
 * sideways. Every value is made up. Sabotage: tests/sabotage/landing-94.mjs.
 */
import { expect, test } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, signedInAdmin, signedInAs, tag } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { seedTeam, shot } from './support/landing-78';
import { correct, issue, issuedMonth, typeChallenge } from './support/landing-94';

test('Arabic: a corrected report reads right to left, wide and on a phone', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const { admin } = await signedInAdmin(page);
  const { manager } = await seedTeam(tag());
  await withArabicOn(admin.id, 'made up: a corrected report in Arabic', async () => {
    await readsArabic(manager.id);
    const m = await signedInAs(browser, manager, '/reports');
    const mp = m.page;
    const { number, url } = await issuedMonth(mp, 'تأخير مختلق');
    await mp.locator('[data-report-correct]').click();
    await expect(mp.getByRole('dialog')).toContainText('يبقى التقرير المصدر كما هو');
    await mp.keyboard.press('Escape');
    await correct(mp, 'سبب مختلق');
    const second = mp.url();
    await typeChallenge(mp, 'تأخير مختلق بعد التصحيح');
    await expect(mp.locator('[data-report-version]')).toContainText('النسخة 2، تصحح');
    await expect(mp.locator('[data-report-version]')).toContainText('السبب: سبب مختلق');
    await expect(mp.locator('[data-report-changes]')).toContainText('أُزيل: تأخير مختلق');
    await expect(mp.locator('[data-report-section="pipeline"]')).toContainText('كما كان في');
    await issue(mp);
    await expect(mp.locator('[data-report-number]')).toHaveText(`${number}-V2`);
    await shot(mp, 'l94-ar-version-2-1440');
    await mp.goto(url);
    await expect(mp.locator('[data-report-version]')).toContainText('حل محله');
    await shot(mp, 'l94-ar-replaced-1440');
    await mp.setViewportSize(PHONE);
    for (const [path, name] of [
      ['/reports', 'l94-ar-list-375'],
      [url, 'l94-ar-replaced-375'],
      [second, 'l94-ar-version-2-375'],
    ] as const) {
      await mp.goto(path);
      await hydrated(mp);
      await expect(mp.locator('html')).toHaveAttribute('dir', 'rtl');
      expect(await sideways(mp), path).toBeLessThanOrEqual(0);
      await shot(mp, name);
    }
    await m.context.close();
  });
});
