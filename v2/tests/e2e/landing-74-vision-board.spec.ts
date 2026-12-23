/**
 * Landing 74 (V672) — the Vision board in the browser (boards 22 to 24), against a made-up department of its own. A
 * member opens it from Reports and reads three columns side by side: their appraisal's items with a target and their
 * own figure, their tasks and latest achievement, their department's KPI pace; each column opens the page behind it.
 * On a phone one column shows at a time, chosen by its name, and nothing scrolls sideways. A member has no way to
 * change the board. An admin changes it by clicks for that one department — hides a column, renames one, moves a block,
 * adds one — and the member's board follows. A person with no level is told it is not theirs. Every value is made up.
 * With L74_SHOTS set to a folder, each view is saved there as a picture (for the builder's own look; nothing reads it).
 * Sabotage: tests/sabotage/landing-74-e2e.mjs.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { hydrated, personAs, signedInAs } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { seedVision } from './support/landing-74';

const SHOTS = process.env.L74_SHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
const DESK = { width: 1440, height: 900 };

test('the Vision board: what a person sees, wide and on a phone, and what an admin changes by clicks', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize(DESK);
  const seed = await seedVision(page, browser);
  try {
    // ------------------------------------------------------------------ the member, from Reports
    const m = await signedInAs(browser, seed.member, '/reports');
    const mp = m.page;
    await hydrated(mp);
    await mp.locator('#main').getByRole('link', { name: 'Vision board' }).click();
    await expect(mp).toHaveURL(/\/reports\/vision$/);
    await expect(mp.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(mp.locator('nav a[aria-current="page"]').filter({ hasText: 'Reports' }).first()).toBeVisible();
    const column = (type: string) => mp.locator(`[data-vision-column="${type}"]`);
    const tile = (key: string) => mp.locator(`[data-vision-block="my_tasks"] [data-vision-tile="${key}"] dd`);
    await expect(mp.locator('[data-vision-column]')).toHaveCount(3);
    for (const c of ['column_appraisal', 'column_work', 'column_department']) await expect(column(c)).toBeVisible();
    const pct = column('column_appraisal').locator('[data-vision-pct]');
    await expect(pct).toHaveCount(2);
    await expect(pct.first(), 'their own figure').toHaveText('62%');
    await expect(pct.last(), 'no figure yet').toHaveText('—');
    await expect(tile('open')).toHaveText('2');
    await expect(tile('due_today')).toHaveText('1');
    await expect(tile('done_month')).toHaveText('1');
    await expect(column('column_work').locator('[data-vision-achievement]').first()).toContainText(seed.title);
    await expect(column('column_department').locator('[data-vision-kpi]')).toHaveCount(1);
    await expect(mp.locator('[data-vision-edit]'), 'a member has no way to change the board').toHaveCount(0);
    expect(await sideways(mp), 'nothing scrolls sideways at 1440 px').toBeLessThanOrEqual(0);
    await shot(mp, 'member-1440');
    await mp.locator('[data-vision-open="column_appraisal"]').click();
    await expect(mp, 'the column opens the page behind it').toHaveURL(new RegExp(`/appraisal/${seed.appraisalId}$`));

    // ------------------------------------------------------------------ the phone: one column at a time
    await mp.setViewportSize(PHONE);
    await mp.goto('/reports/vision');
    await hydrated(mp);
    await expect(column('column_appraisal')).toBeVisible();
    await expect(column('column_work'), 'one column at a time on a phone').toBeHidden();
    await shot(mp, 'member-375-first');
    await mp.getByRole('tab', { name: 'My work' }).click();
    await expect(column('column_work')).toBeVisible();
    await expect(column('column_appraisal')).toBeHidden();
    await shot(mp, 'member-375-work');
    const short = await mp
      .locator('main')
      .locator('a:visible, button:visible')
      .evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.outerHTML));
    expect(short, 'every tap target on the page is at least 44 px high').toEqual([]);
    await mp.getByRole('tab', { name: 'Department' }).click();
    await expect(column('column_department')).toBeVisible();
    await shot(mp, 'member-375-department');
    expect(await sideways(mp), 'nothing scrolls sideways at 375 px').toBeLessThanOrEqual(0);

    // ------------------------------------------------------------------ an admin changes it, for this department only
    await page.goto('/reports/vision');
    await hydrated(page);
    await shot(page, 'admin-1440');
    await page.locator('[data-vision-edit]').click();
    await expect(page).toHaveURL(/\/settings\/performance/);
    await hydrated(page);
    const card = page.locator('[data-setting="vision.board"]');
    await expect(card.locator('[data-setting-value]')).toContainText('Personal KPIs');
    await card.locator('[data-setting-change]').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Department', { exact: true }).first().click();
    await page.getByRole('option', { name: seed.department }).click();
    const row = (i: number) => dialog.locator(`[data-setting-row="${i}"]`);
    await expect(row(0).getByLabel('Name in English')).toHaveValue('Personal');
    await row(0).getByRole('switch').click(); // the first column is hidden, and its blocks with it
    await row(3).getByLabel('Name in English').fill('Made-up desk');
    await row(4)
      .getByRole('button', { name: /^Move down row/ })
      .click(); // the tasks go under the achievements
    await dialog.locator('[data-setting-row-add]').click();
    await row(9).getByRole('combobox').click();
    await page.getByRole('option', { name: 'Block: my tasks' }).click();
    await row(9).getByLabel('Name in English').fill('Made-up extra');
    await row(9).getByLabel('Name in Arabic').fill('إضافة تجريبية');
    await row(9).getByLabel('Lines at most').fill('5');
    await dialog.getByLabel('Reason').fill('Made up: this department only');
    await shot(page, 'admin-setting-1440');
    await page.setViewportSize(PHONE);
    await expect(row(9).locator('[data-setting-row-remove]')).toBeVisible();
    expect(await sideways(page), 'the list is changed on a phone too, nothing sideways').toBeLessThanOrEqual(0);
    await shot(page, 'admin-setting-375');
    await page.setViewportSize(DESK);
    await dialog.locator('[data-setting-save]').click();
    await expect(dialog).toBeHidden();

    await mp.setViewportSize(DESK);
    await mp.goto('/reports/vision');
    await expect(mp.locator('[data-vision-column]'), 'a hidden column is gone').toHaveCount(2);
    await expect(mp.getByRole('heading', { level: 2, name: 'Made-up desk' })).toBeVisible();
    const order = await mp
      .locator('[data-vision-block]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-vision-block')));
    expect(order, 'the blocks stand in the order the admin set').toEqual([
      'latest_achievements',
      'my_tasks',
      'kpi_pace',
      'department_year',
      'my_tasks',
    ]);
    await expect(mp.getByRole('heading', { level: 3, name: 'Made-up extra' })).toBeVisible();
    await shot(mp, 'member-changed-1440');
    await m.context.close();

    // ------------------------------------------------------------------ a person with no level
    const nobody = await signedInAs(browser, await personAs('none'), '/reports/vision');
    await expect(nobody.page.locator('[data-state="no-access"]')).toBeVisible();
    await expect(nobody.page.locator('[data-vision-board]')).toHaveCount(0);
    await nobody.context.close();
  } finally {
    await seed.close();
  }
});
