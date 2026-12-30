/**
 * Landing 93: a colleague's page leads nobody to a page they may not open; Escape closes an Edit window nobody changed
 * and keeps one with typed words; a file that is not accepted says so, with no Try again — in English on a PC and in
 * Arabic on a phone. Everyone and everything here is made up (rule 7).
 * Sabotages: tests/sabotage/escape-and-back.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, personAs, seedOrg, signedInAdmin, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE } from './support/landing-34';

async function walk(page: Page, colleague: Page, ids: { admin: string; org: string }, refused: string) {
  await colleague.goto(`/people/${ids.admin}`);
  await hydrated(colleague);
  await expect(colleague.locator('main h1')).toBeVisible();
  await expect(
    colleague.locator('main a[href*="/settings/org"]'),
    'a member is led to a page they may not open',
  ).toHaveCount(0);

  await page.goto('/settings/org?tab=access');
  await hydrated(page);
  const box = page.getByRole('dialog');
  const edit = page.locator('[data-role-row="viewer"]').getByRole('button').first();
  await edit.click();
  await expect(box).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box, 'Escape closes a window nobody changed').toHaveCount(0);
  await edit.click();
  await box.locator('input').first().fill('Made up');
  await page.keyboard.press('Escape');
  await expect(box, 'Escape keeps typed words').toBeVisible();

  await page.goto(`/partners/${ids.org}`);
  await hydrated(page);
  const files = page.locator('[data-record-files]').first();
  await files
    .locator('input[type=file]')
    .setInputFiles({ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('made up') });
  await files.getByRole('combobox').first().click();
  await page.getByRole('option').last().click();
  await files.locator('[data-file-upload]').click();
  await expect(files.getByRole('alert')).toHaveText(`page.html: ${refused}`);
  await expect(files.locator('[data-file-retry]')).toHaveCount(0);
}

test('small faults before go-live, in English on a PC and in Arabic on a phone', async ({ page, browser }) => {
  const { call, admin } = await signedInAdmin(page);
  const org = await seedOrg(call, 'Files');
  const member = await personAs('member');
  const other = await signedInAs(browser, member);
  const ids = { admin: admin.id, org: org.id };
  await page.setViewportSize(DESKTOP);
  await walk(page, other.page, ids, 'This kind of file is not accepted');
  await withArabicOn(admin.id, 'made up: small faults', async () => {
    await readsArabic(admin.id);
    await readsArabic(member.id);
    await page.setViewportSize(PHONE);
    await other.page.setViewportSize(PHONE);
    await walk(page, other.page, ids, 'هذا النوع من الملفات غير مقبول');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });
  await other.context.close();
});
