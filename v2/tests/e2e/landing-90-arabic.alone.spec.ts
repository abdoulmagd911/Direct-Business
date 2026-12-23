/**
 * Landing 90 in Arabic, wide and on a phone: Arabic headings are matched, every word is Arabic, nothing is off the
 * screen's side. Alone: Arabic is one setting for everyone. Every value is made up.
 */
import { expect, test } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { clientId, hydrated, signedInAdmin, tag } from './support/landing-32';
import { DESKTOP, PHONE } from './support/landing-34';
import { chooseFile, offSide, outcomes } from './support/landing-90';

test('Arabic: a file with Arabic headings, wide and on a phone', async ({ page }) => {
  const { admin } = await signedInAdmin(page);
  await withArabicOn(admin.id, 'made up: Landing 90 in Arabic', async () => {
    await readsArabic(admin.id);
    for (const size of [DESKTOP, PHONE]) {
      const w = tag();
      const id = clientId();
      await page.setViewportSize(size);
      await page.goto('/partners/load');
      await hydrated(page);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await chooseFile(page, [
        ['رقم العميل', 'اسم الشركة', 'نوع الدفع', 'اسم المسؤول', 'البريد الإلكتروني'],
        [id, `شركة اختبار ${w} المحدودة`, 'مسبق', 'منى تجريبية', 'خطأ'],
        [id, `TEST ${w} Other`, 'آجل', '', ''],
      ]);
      await expect(page.locator('[data-load-columns] [role="combobox"]')).toHaveText([
        'رقم العميل',
        'الاسم التجاري',
        'نوع الدفع',
        'اسم جهة الاتصال',
        'بريد جهة الاتصال',
      ]);
      expect(await offSide(page), 'nothing past the side of the screen').toEqual([]);
      await page.locator('[data-load-preview]').click();
      await expect(page.locator('[data-load-row]')).toHaveCount(2);
      expect(await outcomes(page)).toEqual(['2 new', '3 look']);
      await page.getByRole('combobox', { name: 'النوع إذا لم يذكره الملف' }).click();
      await page.getByRole('option').nth(1).click();
      expect(await offSide(page), 'nothing past the side of the screen').toEqual([]);
      if (process.env.SHOTS)
        await page.screenshot({ path: `${process.env.SHOTS}/ar-${size.width}.png`, fullPage: true });
      await page.locator('[data-load-start]').click();
      await expect(page.locator('[data-load-total="created"]')).toHaveText('1');
      expect(await offSide(page), 'nothing past the side of the screen').toEqual([]);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ar-done-${size.width}.png` });
      await page.locator('[data-load-undo]').click();
      await expect(page.locator('#load-result')).toHaveText('تم التراجع');
    }
  });
});
