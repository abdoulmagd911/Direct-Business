/**
 * Landing 62f — a KPI whose result is typed each month (V93, V500, V570 to V573). An admin makes two categories typed
 * KPIs (a percentage and a SAR figure); KPI pace shows them not measured until a month is typed; the result is typed
 * with its day, corrected, undone, made Final with a reason and removed with one; the Overview reads the same figure.
 * Nothing scrolls sideways at a phone's width. Every name and number is made up (rule 7).
 * Sabotage: tests/sabotage/landing-62f-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { DESKTOP, hydrated, PHONE, sideways, signedInAs } from './support/landing-34';
import { adminOfNewDepartment, cardOf, planInForce, shot } from './support/landing-62f';
import { makePerson, signIn, sql } from './support/stack';

test('a KPI is typed each month: set up, typed, corrected, undone, final, removed', async ({ page, browser }) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(20_000);
  const { admin, deptId } = await adminOfNewDepartment();
  await page.setViewportSize(DESKTOP);
  await signIn(page, admin.email, '/settings/performance');
  await hydrated(page);
  const planId = await planInForce(page, deptId);
  await page.goto(`/settings/performance/${planId}`);
  await hydrated(page);
  const dialog = () => page.getByRole('dialog');
  const said = (words: string) => expect(page.getByText(words, { exact: true }).last()).toBeVisible();
  const kpi = (code: string) => page.locator(`[data-kpi="${code}"]`);
  const figure = (code: string, period: string) => kpi(code).locator(`[data-kpi-period="${period}"] dd`);
  const pick = async (label: string, option: string) => {
    await dialog().getByLabel(label, { exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };

  // ------------------------------------------------------------------ the two KPIs are set up
  await page.locator('[data-kpi-add]').click();
  await dialog().getByLabel('Category').click();
  await page.getByRole('option', { name: 'Problem solving', exact: true }).click();
  await pick('How it is measured', 'Typed each month');
  await pick('Unit', 'Percentage');
  await dialog().getByLabel('A quarter is', { exact: true }).click();
  await expect(
    page.getByRole('option', { name: 'The months added up' }),
    'a percentage is never offered as a sum',
  ).toHaveCount(0);
  await page.getByRole('option', { name: 'The average of its months' }).click();
  await pick('Target for', 'The whole year');
  await expect(dialog().locator('[data-kpi-per-says]')).toHaveText(
    'Every month of the year has this same target. It replaces what the quarters hold.',
  );
  await expect(dialog().getByLabel('Year: how many'), 'a typed KPI has no number of achievements').toHaveCount(0);
  await dialog().getByLabel('Year: target').fill('90');
  await shot(page, 'en-1440-setup');
  await dialog().locator('[data-kpi-save]').click();
  await said('Targets of Problem solving saved');
  await expect(figure('PROBLEM', 'year'), 'the year is the average, not a sum').toHaveText('90%');
  await expect(figure('PROBLEM', 'q1')).toHaveText('90%');
  await page.locator('[data-kpi-add]').click();
  await dialog().getByLabel('Category').click();
  await page.getByRole('option', { name: 'Awards', exact: true }).click();
  await pick('How it is measured', 'Typed each month');
  await pick('Unit', 'SAR');
  await pick('Target for', 'The whole year');
  await dialog().getByLabel('Year: target').fill('1200000');
  await dialog().locator('[data-kpi-save]').click();
  await said('Targets of Awards saved');
  await expect(figure('AWARD', 'q1'), 'a figure that adds up is shared by the months').toHaveText('300,000');
  await expect(page.locator('[data-target-row]').first(), 'a month row shows the target in its unit').toContainText(
    '90%',
  );
  await shot(page, 'en-1440-plan');

  // ------------------------------------------------------------------ not measured until it is typed
  await page.goto('/reports/kpi-pace');
  await hydrated(page);
  const card = cardOf(page, planId, 'PROBLEM');
  const revenue = cardOf(page, planId, 'AWARD');
  await expect(card.locator('[data-pace-status]')).toHaveText('Not measured');
  await expect(card.locator('[data-pace-actual]'), 'nothing typed is a dash, never 0').toHaveText('—');
  await expect(revenue.locator('h3')).toHaveText('Awards (SAR)');
  await card.locator('[data-result-type]').click();
  await dialog().locator('[data-result-save]').click();
  await expect(dialog().getByText('Type a number'), 'an empty result is refused in words').toBeVisible();
  await dialog().getByLabel('Result, %').fill('45');
  await dialog().getByLabel('Note').fill('Made-up survey of twelve clients');
  await shot(page, 'en-1440-form');
  await dialog().locator('[data-result-save]').click();
  await said('Result of Problem solving saved');
  await expect(card.locator('[data-pace-actual]')).toHaveText('45%');
  await expect(card.locator('[data-pace-pct]')).toHaveText('50%');
  await expect(card.locator('[data-pace-status]')).toHaveText('Behind');
  await expect(card.locator('[data-pace-typed]')).toContainText('Provisional');
  await revenue.locator('[data-result-type]').click();
  await dialog().getByLabel('Result, SAR').fill('100,000');
  await dialog().locator('[data-result-save]').click();
  await expect(revenue.locator('[data-pace-actual]')).toHaveText('100,000');

  // ------------------------------------------------------------------ corrected, and undone
  await card.locator('[data-result-type]').click();
  await dialog().getByLabel('Result, %').fill('88');
  await expect(dialog().locator('[data-result-reason]'), 'a provisional result needs no reason').toHaveCount(0);
  await dialog().locator('[data-result-save]').click();
  await expect(card.locator('[data-pace-actual]')).toHaveText('88%');
  await expect(card.locator('[data-pace-status]')).toHaveText('On track');
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(card.locator('[data-pace-actual]'), 'Undo brings the figure back').toHaveText('45%');

  // ------------------------------------------------------------------ final needs a reason
  await card.locator('[data-result-type]').click();
  await dialog().getByLabel('Result, %').fill('81');
  await dialog().getByRole('checkbox', { name: 'This figure is final' }).check();
  await dialog().locator('[data-result-save]').click();
  await expect(dialog().getByText('A reason is needed')).toBeVisible();
  await dialog().locator('[data-result-reason]').fill('Made up: the survey closed');
  await dialog().locator('[data-result-save]').click();
  await expect(card.locator('[data-pace-typed]')).toContainText('Final');
  await expect(card.locator('[data-pace-actual]')).toHaveText('81%');
  await shot(page, 'en-1440-pace');

  // ------------------------------------------------------------------ the Overview reads the same
  // read by the department's own manager, whose Overview lists that department alone
  const reader = await makePerson();
  await sql(
    `update core.person set department_id = $1, role_id = (select id from core.role where key = 'manager') where id = $2`,
    [deptId, reader.id],
  );
  const seen = await signedInAs(browser, reader, '/overview');
  await hydrated(seen.page);
  const onOverview = seen.page.locator('[data-overview-kpi]', { hasText: 'Problem solving' });
  await expect(onOverview).toContainText('81%');
  await expect(onOverview.locator('[data-overview-typed-months]')).toContainText('1 of 3 months typed');
  await shot(seen.page, 'en-1440-overview');
  await seen.context.close();

  // ------------------------------------------------------------------ a phone
  await page.setViewportSize(PHONE);
  await page.goto('/reports/kpi-pace');
  await hydrated(page);
  expect(await sideways(page), 'KPI pace does not scroll sideways').toBeLessThanOrEqual(0);
  await shot(page, 'en-375-pace');
  await card.locator('[data-result-type]').click();
  await expect(dialog().getByLabel('Result, %')).toHaveValue('81');
  expect(await sideways(page), 'nor does the form').toBeLessThanOrEqual(0);
  await shot(page, 'en-375-form');

  // ------------------------------------------------------------------ removed, with a reason
  await dialog().locator('[data-result-remove]').click();
  await dialog().locator('[data-reason]').fill('Made up: typed for the wrong KPI');
  await dialog().locator('[data-reason-save]').click();
  await expect(card.locator('[data-pace-status]'), 'a removed result leaves the month not measured').toHaveText(
    'Not measured',
  );
  await page.goto(`/settings/performance/${planId}`);
  await hydrated(page);
  await expect(kpi('PROBLEM')).toBeVisible();
  expect(await sideways(page), 'nor the plan').toBeLessThanOrEqual(0);
  await shot(page, 'en-375-plan');
  await kpi('AWARD').locator('[data-kpi-act="edit"]').click();
  await expect(dialog().locator('[data-kpi-how-fixed="results"]'), 'one with results stays typed').toBeVisible();
  expect(await sideways(page), 'nor its form').toBeLessThanOrEqual(0);
  await shot(page, 'en-375-setup');
});
