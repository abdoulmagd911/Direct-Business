/**
 * Landing 95 — every list saves to a file, and Achievements, Discount codes, Files and Activity keep saved views
 * (V780, V781). An admin saves the pipeline as a file, this view's cards and every board's; a filter kept as a view
 * opens again from its pill, stands in the address and lets go when the filter changes; a list that cannot be read to
 * its end saves no file and says so; on a phone Export is a full touch target and nothing scrolls sideways. Every value
 * is made up (rule 7).
 * Sabotage: tests/sabotage/landing-95-views-and-export.mjs.
 */
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PHONE, sideways } from './support/landing-34';
import { boardFor, cardsOn, hydrated, partner, teamFor } from './support/pipeline';
import { makePerson, signIn } from './support/stack';

const admin = async (page: Page) => {
  const me = await makePerson({ admin: true });
  await teamFor(me);
  await signIn(page, me.email, '/my-day');
  await hydrated(page);
  return me.id.slice(0, 8);
};
/** Presses Export (and the choice of rows, when there is one) and reads the file that was saved. */
async function saved(page: Page, name: string, choice?: 'view' | 'all'): Promise<string[]> {
  const file = page.waitForEvent('download');
  await page.locator(`[data-export="${name}"]`).click();
  if (choice) await page.locator(`[data-export-${choice}]`).click();
  const got = await file;
  expect(got.suggestedFilename()).toBe(`${name}.csv`);
  const text = await readFile(await got.path(), 'utf8');
  expect(text.charCodeAt(0), 'the byte-order mark').toBe(0xfeff);
  return text.slice(1).split('\r\n');
}

test('the pipeline is saved as a file: this view, then every board', async ({ page }) => {
  test.setTimeout(120_000);
  const tag = await admin(page);
  const org = await partner(page.context(), `Made-up Partner ${tag}`);
  const board = await boardFor(page.context(), tag);
  await cardsOn(page.context(), board, [
    { title: '=1+1 trip', value: 100_000, partner: org, due: 90 },
    { title: 'Sales meeting', value: 200_000.5, partner: org, due: -90 },
  ]);
  await page.goto(`/pipeline?board=${board}&due=overdue`);
  await hydrated(page);
  await expect(page.locator('[data-card]')).toHaveCount(1);
  const view = await saved(page, 'pipeline', 'view');
  expect(view).toHaveLength(2);
  expect(view[0]).toContain('"Board","Number","Title","Stage"');
  expect(view[1]).toContain(`"Sales meeting","Lead","","Made-up Partner ${tag}"`);
  expect(view[1]).toContain(',200000.5,');
  await expect(page.getByText('1 row saved to a file')).toBeVisible();
  const all = await saved(page, 'pipeline', 'all');
  expect(all.filter((l) => l.includes(`Made-up Partner ${tag}`))).toHaveLength(2);
  expect(all.join('\n')).toContain('"\'=1+1 trip"');
});

const PAGES = [
  { path: '/kpis/achievements', q: 'mine=1' },
  { path: '/files', q: 'purpose=contract' },
  { path: '/activity', q: 'tab=changes&since=2026-12-01' },
];
test('a filter is kept as a view on Achievements, Files and Activity, and opens again', async ({ page }) => {
  test.setTimeout(150_000);
  const tag = await admin(page);
  for (const p of PAGES) {
    const bar = page.locator('[data-saved-views]');
    const pill = bar.getByRole('button', { name: `View ${tag}`, exact: true });
    await page.goto(`${p.path}?${p.q}`);
    await hydrated(page);
    await expect(bar.locator('[data-view="all"]')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('[data-view-save]').click();
    await page.getByLabel('Name', { exact: true }).fill(`View ${tag}`);
    await page.locator('[data-view-save-confirm]').click();
    await expect(pill, p.path).toHaveAttribute('aria-pressed', 'true');
    await bar.locator('[data-view="all"]').click();
    await expect(bar.locator('[data-view="all"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page).not.toHaveURL(/view=/);
    await pill.click();
    await expect(page).toHaveURL(new RegExp(`${p.q.split('&').at(-1)}.*view=`));
    await page.reload();
    await hydrated(page);
    await expect(pill, `${p.path} after a reload`).toHaveAttribute('aria-pressed', 'true');
  }
  // set as the one that opens first, it opens on the bare page only
  await page.goto('/kpis/achievements');
  await hydrated(page);
  await page.locator('[data-view-menu]').click();
  await page.locator('[data-view-default]').click();
  await expect(page.locator('[data-view-default-mark]')).toBeVisible();
  await page.goto('/kpis/achievements');
  await expect(page).toHaveURL(/mine=1&view=/);
  await page.goto('/kpis/achievements?past=1');
  await hydrated(page);
  await expect(page.locator('[data-view-default-mark]')).toBeVisible();
  await expect(page).toHaveURL(/\?past=1$/);
});

test('discount codes keep a state, a search and an order as a view', async ({ page }) => {
  const tag = await admin(page);
  await page.goto('/codes');
  await hydrated(page);
  const pill = page.locator('[data-saved-views]').getByRole('button', { name: `View ${tag}`, exact: true });
  await page.locator('[data-view="expired"]').click();
  await page.locator('[data-codes-search]').fill('made-up');
  await page.getByRole('combobox', { name: 'Sort' }).click();
  await page.getByRole('option', { name: 'Code', exact: true }).click();
  await page.locator('[data-view-save]').click();
  await page.getByLabel('Name', { exact: true }).fill(`View ${tag}`);
  await page.locator('[data-view-save-confirm]').click();
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await hydrated(page);
  await expect(page.locator('[data-codes-search]')).toHaveValue('');
  await pill.click();
  await expect(page.locator('[data-codes-search]')).toHaveValue('made-up');
  await expect(page.getByRole('combobox', { name: 'Sort' })).toContainText('Code');
  await page.locator('[data-codes-search]').fill('');
  await expect(pill, 'another search is no longer the view').toHaveAttribute('aria-pressed', 'false');
});

test('a list that cannot be read saves no file, and says so', async ({ page }) => {
  await admin(page);
  await page.goto('/kpis/achievements');
  await hydrated(page);
  let files = 0;
  page.on('download', () => (files += 1));
  await page.route('**/rpc/achievements', (r) => r.fulfill({ status: 400, json: { code: 'P0001', message: 'no' } }));
  await page.locator('[data-export="achievements"]').click();
  await expect(page.getByText('The file was not saved')).toBeVisible();
  expect(files).toBe(0);
});

test('on a phone Export is a full touch target and nothing scrolls sideways', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PHONE);
  await admin(page);
  const lists = ['tasks', 'partners', 'suppliers', 'projects', 'kpis/achievements', 'codes', 'files', 'activity'];
  for (const path of [...lists, 'reports']) {
    await page.goto(`/${path}`);
    await hydrated(page);
    const button = page.locator('[data-export]');
    await expect(button, path).toBeVisible();
    const box = await button.boundingBox();
    expect(box!.height, path).toBeGreaterThanOrEqual(44);
    expect(await sideways(page), path).toBeLessThanOrEqual(0);
  }
});
