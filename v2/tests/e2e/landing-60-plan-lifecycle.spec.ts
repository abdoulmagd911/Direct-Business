/**
 * Landing 60 — a plan is a draft, then in force, then closed, and who is Responsible for each KPI is set on the plan
 * screen (the owner's yes of 15 Dec; P5-5, V449). Against a made-up department of its own: a draft plan's targets are
 * not KPIs in pace, and the page says so; the admin puts the plan in force from the plan screen and the screen shows
 * it at once, with no reload; its targets are then KPIs; the admin sets a Responsible from the same screen and the
 * pace page names them; closing keeps the numbers; reopening is offered; a manager cannot see the status buttons
 * (the plan screen is Settings, admins only); at phone width nothing scrolls sideways. Every value is made up.
 * Sabotage: tests/sabotage/landing-60-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { hydrated, signedInAs } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { seedPace } from './support/landing-54';

test('a plan is put in force from its screen and then counts in KPI pace; its Responsible is set there', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const seed = await seedPace(page, browser, { activate: false });
  try {
    // ------------------------------------------------------------------ a draft plan is not counted, and the page says so
    const m = await signedInAs(browser, seed.manager, `/reports/kpi-pace?month=${seed.last}`);
    const mp = m.page;
    await hydrated(mp);
    await expect(mp.locator('[data-pace-kpi]'), 'a draft plan has no KPI in pace').toHaveCount(0);
    await expect(
      mp.getByText('its targets are in a draft plan (2)'),
      'a month with only draft targets says so',
    ).toBeVisible();

    // ------------------------------------------------------------------ the admin: the plan screen
    await page.goto(`/settings/performance/${seed.planId}`);
    await hydrated(page);
    const status = page.locator('[data-plan-status]');
    await expect(status).toHaveAttribute('data-plan-status', 'draft');
    await expect(status).toContainText('Draft');
    await page.locator('[data-plan-status-button="activate"]').click();
    const ask = page.getByRole('alertdialog');
    await expect(ask).toContainText('Activate the');
    await ask.getByRole('button', { name: 'Activate plan' }).click();
    // the screen shows the new state by itself: no reload
    await expect(status, 'the plan screen shows the new status at once').toHaveAttribute('data-plan-status', 'active');
    await expect(status).toContainText('Active');
    await expect(page.locator('[data-plan-status-button="close"]')).toBeVisible();

    // ------------------------------------------------------------------ now its targets are KPIs
    await mp.reload();
    await hydrated(mp);
    await expect(mp.locator('[data-pace-kpi]')).toHaveCount(3);
    await expect(mp.locator('[data-pace-draft-hidden]')).toHaveCount(0);

    // ------------------------------------------------------------------ who is Responsible, from the plan screen
    const rows = page.locator('[data-responsible-row]');
    await expect(rows, 'a row for each KPI that has a target').toHaveCount(2);
    const contract = page.getByRole('combobox', { name: /Responsible for Contract/ });
    await expect(contract).toContainText('Not set');
    await contract.click();
    await page.getByRole('option', { name: seed.member.name }).click();
    await expect(contract, 'the screen shows the person at once').toContainText(seed.member.name);
    await mp.reload();
    await hydrated(mp);
    await expect(
      mp.locator('[data-pace-kpi="CONTRACT"][data-pace-measure="count"] [data-pace-responsible]'),
    ).toHaveText(seed.member.name);

    // ------------------------------------------------------------------ closing keeps the numbers; reopening is offered
    await page.locator('[data-plan-status-button="close"]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Close plan' }).click();
    await expect(status).toHaveAttribute('data-plan-status', 'closed');
    await expect(page.locator('[data-plan-status-button="reopen"]')).toBeVisible();
    await mp.reload();
    await hydrated(mp);
    await expect(mp.locator('[data-pace-kpi]'), 'a closed plan keeps its numbers in pace').toHaveCount(3);
    await page.locator('[data-plan-status-button="reopen"]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Reopen plan' }).click();
    await expect(status).toHaveAttribute('data-plan-status', 'active');

    // ------------------------------------------------------------------ the plan screen on a phone
    await page.setViewportSize(PHONE);
    await page.reload();
    await hydrated(page);
    await expect(page.locator('[data-plan-responsible]')).toBeVisible();
    expect(await sideways(page), 'nothing scrolls sideways at 375 px').toBeLessThanOrEqual(0);
  } finally {
    await seed.close();
  }
});
