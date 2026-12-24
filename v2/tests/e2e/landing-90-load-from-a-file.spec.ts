/**
 * Landing 90 (V580 to V584): a file of organisations is chosen, matched, previewed, loaded and undone; a repeat inside
 * the file joins, a number under another name waits for a person, the same file again adds nothing; a person without
 * the power to identify has no button and no page. Every value is made up. Sabotage: tests/sabotage/landing-90-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { clientId, hydrated, personAs, signedInAdmin, signedInAs, tag } from './support/landing-32';
import { chooseFile, outcomes } from './support/landing-90';

test('a file is matched, previewed, loaded, found again and undone', async ({ page }) => {
  const { call } = await signedInAdmin(page);
  const w = tag();
  const [a, b] = [clientId(), clientId()];
  const file = [
    ['ID', 'Trading Name', 'اسم الشركة بالعربي', 'Payment Mode', 'Contact Name', 'Contact Email', 'Credit Limit'],
    [a, `TEST ${w} Noor Trading`, `اختبار ${w} النور`, 'Prepaid', 'Test Mona', `mona.${w}@example.test`, '5000'],
    ['', `test ${w} NOOR trading LLC`, '', '', 'Test Omar', `omar.${w}@example.test`, ''],
    [b, `TEST ${w} Safa`, '', 'Postpaid', '', 'not a mail', ''],
    [a, `TEST ${w} Other`, '', '', '', '', ''],
    ['', '', '', '', 'Test Nobody', '', ''],
  ];
  await page.goto('/partners');
  await hydrated(page);
  await page.locator('[data-partner-load]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Load from a file' })).toBeVisible();
  await chooseFile(page, file);
  const columns = page.locator('[data-load-columns] > li');
  await expect(columns.nth(0).getByRole('combobox')).toHaveText('Client ID');
  await expect(columns.nth(2).getByRole('combobox')).toHaveText('Trade name (Arabic)');
  await expect(columns.nth(6).getByRole('combobox'), 'money is not loaded').toHaveText('Not loaded');
  await page.locator('[data-load-preview]').click();
  await expect(page.locator('[data-load-row]')).toHaveCount(5);
  expect(await outcomes(page)).toEqual(['2 new', '3 join', '4 new', '5 look', '6 bad']);
  await expect(page.locator('[data-load-row="4"]')).toContainText('not a mail is not an email');
  await expect(page.locator('[data-load-start]'), 'a type is needed first').toBeDisabled();
  await page.getByRole('combobox', { name: 'Type, where the file gives none' }).click();
  await page.getByRole('option', { name: 'Corporate' }).click();

  // the number under another name: a person says it is another organisation, which goes in without it
  await page.locator('[data-load-row="5"]').getByRole('combobox').click();
  await page.getByRole('option', { name: 'Another one, without the number' }).click();
  await expect(page.locator('[data-load-start]')).toHaveText('Load 3 organisations');
  await page.locator('[data-load-start]').click();
  const total = (k: string) => page.locator(`[data-load-total="${k}"]`);
  await expect(total('created')).toHaveText('3');
  await expect(total('contacts')).toHaveText('2');
  await expect(total('client_ids')).toHaveText('2');
  await expect(total('rows_left')).toHaveText('1');
  const found = async () => ((await call('partners', { p_filters: { q: w }, p_limit: 50 })) as { total: number }).total;
  expect(await found()).toBe(3);

  // the same file again brings nothing new
  await page.locator('[data-load-another]').click();
  await chooseFile(page, file.slice(0, 4));
  await page.locator('[data-load-preview]').click();
  await expect(page.locator('[data-load-row]')).toHaveCount(3);
  expect(await outcomes(page)).toEqual(['2 held', '3 held', '4 held']);
  await expect(page.locator('[data-load-start]')).toBeDisabled();

  // one Undo takes a whole load back; this file has no headings, so its first row is an organisation too
  await chooseFile(page, [[`TEST ${w} Fourth`], [`TEST ${w} Fifth`]]);
  await page.locator('[data-load-no-headings] [role="checkbox"]').click();
  await columns.nth(0).getByRole('combobox').click();
  await page.getByRole('option', { name: 'Trade name', exact: true }).click();
  await page.locator('[data-load-preview]').click();
  await page.locator('[data-load-start]').click();
  await expect(total('created')).toHaveText('2');
  expect(await found()).toBe(5);
  await page.locator('[data-load-undo]').click();
  await expect(page.locator('#load-result')).toHaveText('Undone');
  expect(await found()).toBe(3);
});

test('who may not set identifiers has no button and is told at the address', async ({ browser }) => {
  const viewer = await personAs('viewer');
  const v = await signedInAs(browser, viewer, '/partners');
  await hydrated(v.page);
  await expect(v.page.locator('[data-partners-chips]'), 'the list itself is theirs to read').toBeVisible();
  await expect(v.page.locator('[data-partner-load]')).toHaveCount(0);
  await v.page.goto('/partners/load');
  await expect(v.page.locator('[data-state="no-access"]')).toBeVisible();
  await expect(v.page.locator('[data-load-file]')).toHaveCount(0);
  await v.context.close();
});

test('suppliers load from their own list, with no client numbers', async ({ page }) => {
  await signedInAdmin(page);
  const w = tag();
  await page.goto('/suppliers');
  await hydrated(page);
  await page.locator('[data-partner-load]').click();
  await expect(page).toHaveURL(/\/suppliers\/load$/);
  await chooseFile(page, [
    ['ID', 'Supplier name', 'City'],
    ['77', `TEST ${w} Hotel`, 'Riyadh'],
  ]);
  const columns = page.locator('[data-load-columns] [role="combobox"]');
  await expect(columns).toHaveText(['Not loaded', 'Trade name', 'City']);
  await page.locator('[data-load-preview]').click();
  await page.getByRole('combobox', { name: 'Type, where the file gives none' }).click();
  await page.getByRole('option', { name: 'Hotel supplier', exact: true }).click();
  await page.locator('[data-load-start]').click();
  await expect(page.locator('[data-load-total="created"]')).toHaveText('1');
  await page.locator('[data-load-open-list]').click();
  await expect(page.getByText(`TEST ${w} Hotel`).first()).toBeVisible();
});
