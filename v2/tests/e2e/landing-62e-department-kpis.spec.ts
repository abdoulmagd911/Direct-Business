/**
 * Landing 62e — department KPIs kept by clicks (the owner's orders of 22 Dec 2026; V670). An admin opens a plan, makes
 * a category a KPI with a target for each quarter (an empty form and a word in a number box are refused in words),
 * sets the whole year instead and sees it spread over the twelve months, names who is Responsible and reads "1 of 3"
 * on the KPI, hides the KPI and sees it leave KPI pace, shows it again; opens next year's plan as a copy with the
 * targets and the Responsible, and last year's blank; removes a KPI with a reason while its category stays. Nothing
 * scrolls sideways at a phone's width. Every name and number is made up (rule 7).
 * Sabotage: tests/sabotage/landing-62e-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { PHONE, sideways } from './support/landing-34';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
const DESK = { width: 1440, height: 900 };

test('an admin keeps a department KPIs by clicks: quarters, the year, hide, copy, blank, remove', async ({ page }) => {
  test.setTimeout(300_000);
  const admin = await makePerson({ admin: true });
  const tag = admin.id.slice(0, 6);
  const dept = `Made-up KPI dept ${tag}`;
  await sql(`insert into core.department (code, name_en, name_ar) values ($1, $2, $3)`, [
    `k_${tag}`,
    dept,
    `إدارة ${tag}`,
  ]);
  const year = Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' }).slice(0, 4));
  const month = Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' }).slice(5, 7));

  await page.setViewportSize(DESK);
  await signIn(page, admin.email, '/settings/performance');
  await hydrated(page);
  const dialog = () => page.getByRole('dialog');
  const said = (words: string) => expect(page.getByText(words, { exact: true }).last()).toBeVisible();
  const openPlanDialog = async () => {
    await page.goto('/settings/performance');
    await hydrated(page);
    await page.locator('[data-plan-open]').click();
    await dialog().getByLabel('Department').click();
    await page.getByRole('option', { name: dept }).click();
  };
  const rowOf = (y: number) => page.locator('[data-plan-row]', { hasText: `${dept} ${y}` });
  const kpi = (code: string) => page.locator(`[data-kpi="${code}"]`);
  const figure = (code: string, period: string) => kpi(code).locator(`[data-kpi-period="${period}"] dd`);

  // ------------------------------------------------------------------ this year's plan, and its first KPI
  await openPlanDialog();
  await expect(
    dialog().getByLabel('Start from'),
    'a department with no plan starts from the starting categories',
  ).toContainText('The starting categories');
  await dialog().locator('[data-plan-save]').click();
  await said(`The ${year} plan is open`);
  await expect(rowOf(year).locator('[data-plan-row-status]'), 'a new plan is a draft').toHaveAttribute(
    'data-plan-row-status',
    'draft',
  );
  await expect(rowOf(year).locator('[data-plan-row-kpis]'), 'with no KPI yet').toHaveText('No KPI');
  await rowOf(year).locator('a').click();
  await page.waitForURL(/\/settings\/performance\/[0-9a-f-]{36}$/);
  await hydrated(page);
  const planId = page.url().split('/').pop()!;
  await expect(page.locator('[data-plan-kpis]'), 'the plan has its KPI section').toContainText('No KPI yet');

  await page.locator('[data-kpi-add]').click();
  await dialog().locator('[data-kpi-save]').click();
  await expect(dialog().locator('[data-kpi-nothing]'), 'a KPI with no target is refused in words').toHaveText(
    'Type a target for at least one quarter.',
  );
  await dialog().getByLabel('Category').click();
  await page.getByRole('option', { name: 'Contract signed', exact: true }).click();
  await dialog().getByLabel('Q1: how many').fill('six');
  await dialog().locator('[data-kpi-save]').click();
  await expect(dialog().getByText('Type a number'), 'a word in a number box is refused in words').toBeVisible();
  await expect(kpi('CONTRACT'), 'and nothing was saved').toHaveCount(0);
  await dialog().getByLabel('Q1: how many').fill('6');
  await dialog().getByLabel('Q1: deal value, SAR').fill('300000');
  await dialog().getByLabel('Q4: how many').fill('3');
  await dialog().locator('[data-kpi-save]').click();
  await said('Targets of Contract signed saved');
  await expect(figure('CONTRACT', 'q1'), 'the first quarter holds its six').toHaveAttribute('data-kpi-count', '6');
  await expect(figure('CONTRACT', 'q1')).toContainText('SAR 300,000');
  await expect(figure('CONTRACT', 'q2'), 'a quarter with no target shows none').toHaveText('—');
  await expect(figure('CONTRACT', 'q4')).toHaveAttribute('data-kpi-count', '3');
  await expect(figure('CONTRACT', 'year'), 'the year is the sum of its quarters').toHaveAttribute(
    'data-kpi-count',
    '9',
  );
  await expect(
    page.locator('[data-plan-targets] [data-target-row]'),
    'the months are written: three and three',
  ).toHaveCount(6);

  // ------------------------------------------------------------------ the whole year instead
  await kpi('CONTRACT').locator('[data-kpi-act="edit"]').click();
  await expect(dialog().getByLabel('Q1: how many'), 'the form reads the KPI back').toHaveValue('6');
  await dialog().getByLabel('Target for').click();
  await page.getByRole('option', { name: 'The whole year', exact: true }).click();
  await dialog().getByLabel('Year: how many').fill('24');
  await dialog().locator('[data-kpi-save]').click();
  await said('Targets of Contract signed saved');
  // the year first: it is the figure that changed (9 before), so the screen has been read again once it shows 24
  await expect(figure('CONTRACT', 'year'), 'the year holds the figure typed').toHaveAttribute('data-kpi-count', '24');
  for (const q of ['q1', 'q2', 'q3', 'q4'])
    await expect(figure('CONTRACT', q), `${q} is a quarter of the year`).toHaveAttribute('data-kpi-count', '6');
  await expect(page.locator('[data-plan-targets] [data-target-row]'), 'twelve months now').toHaveCount(12);

  // ------------------------------------------------------------------ who is Responsible, read on the KPI
  await expect(kpi('CONTRACT').locator('[data-kpi-responsible]')).toHaveText('Nobody is Responsible yet');
  await page.locator('[data-plan-responsible]').getByRole('combobox').first().click();
  await page.getByRole('option', { name: admin.name }).click();
  await expect(
    kpi('CONTRACT').locator('[data-kpi-responsible]'),
    'the KPI names who, and how many they hold',
  ).toHaveText(`${admin.name} · 1 of 3`);

  // ------------------------------------------------------------------ in force; hidden leaves KPI pace; shown is back
  const ctx = page.context();
  const plan = (await callAs(ctx, 'plan', { p_id: planId })).body as { version: number };
  expect(
    (await callAs(ctx, 'plan_set_status', { p_id: planId, p_status: 'active', p_version: plan.version })).status,
  ).toBe(200);
  const inPace = async () => {
    const r = (await callAs(ctx, 'kpi_pace', {})).body as { rows: { plan_id: string; code: string }[] };
    return r.rows.filter((x) => x.plan_id === planId).map((x) => x.code);
  };
  expect(await inPace(), `the KPI is in this month's pace (month ${month})`).toContain('CONTRACT');
  await kpi('CONTRACT').locator('[data-kpi-act="hide"]').click();
  await said('Contract signed hidden');
  await expect(kpi('CONTRACT').locator('[data-kpi-hidden-chip]'), 'a hidden KPI is marked').toBeVisible();
  await expect(figure('CONTRACT', 'year'), 'and keeps its targets').toHaveAttribute('data-kpi-count', '24');
  expect(await inPace(), 'a hidden KPI is not in KPI pace').not.toContain('CONTRACT');
  await kpi('CONTRACT').locator('[data-kpi-act="show"]').click();
  await said('Contract signed shown');
  await expect(kpi('CONTRACT').locator('[data-kpi-hidden-chip]')).toHaveCount(0);
  expect(await inPace(), 'shown again, it is back').toContain('CONTRACT');

  // ------------------------------------------------------------------ a phone: the section and its form
  await page.setViewportSize(PHONE);
  await page.reload();
  await hydrated(page);
  await expect(kpi('CONTRACT')).toBeVisible();
  expect(await sideways(page), 'the plan does not scroll sideways on a phone').toBeLessThanOrEqual(0);
  await kpi('CONTRACT').locator('[data-kpi-act="edit"]').click();
  await expect(dialog().getByLabel('Q3: how many'), 'the form opens on a phone').toBeVisible();
  expect(await sideways(page), 'nor does the form').toBeLessThanOrEqual(0);
  await dialog().getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.setViewportSize(DESK);

  // ------------------------------------------------------------------ next year: a copy, with targets and Responsible
  await openPlanDialog();
  await expect(dialog().getByLabel('Year'), 'the next free year is next year').toContainText(String(year + 1));
  await expect(
    dialog().getByLabel('Start from'),
    "it starts from a copy of the department's nearest plan",
  ).toContainText(`A copy of ${dept} ${year}`);
  await dialog().getByRole('checkbox', { name: 'Copy the targets too, month for month' }).check();
  await dialog().getByRole('checkbox', { name: 'Copy who is Responsible too' }).check();
  await dialog().locator('[data-plan-save]').click();
  await said(`The ${year + 1} plan is open`);
  await expect(rowOf(year + 1).locator('[data-plan-row-status]')).toHaveAttribute('data-plan-row-status', 'draft');
  await expect(rowOf(year + 1).locator('[data-plan-row-kpis]'), 'the copy has the KPI').toHaveText('1 KPI');
  await expect(rowOf(year).locator('[data-plan-row-status]'), "this year's plan is in force").toHaveAttribute(
    'data-plan-row-status',
    'active',
  );
  await rowOf(year + 1)
    .locator('a')
    .click();
  await page.waitForURL(/\/settings\/performance\/[0-9a-f-]{36}$/);
  await hydrated(page);
  await expect(page.locator('[data-plan-kpis]')).toContainText(`KPIs for ${year + 1}, by quarter`);
  await expect(figure('CONTRACT', 'year'), 'with its targets').toHaveAttribute('data-kpi-count', '24');
  await expect(kpi('CONTRACT').locator('[data-kpi-responsible]'), 'and who is Responsible').toHaveText(
    `${admin.name} · 1 of 3`,
  );

  // ------------------------------------------------------------------ last year: blank
  await openPlanDialog();
  await dialog().getByLabel('Year').click();
  await page.getByRole('option', { name: String(year - 1), exact: true }).click();
  await dialog().getByLabel('Start from').click();
  await page.getByRole('option', { name: 'Blank', exact: true }).click();
  await expect(dialog().locator('[data-plan-start-with]'), 'a blank plan has nothing to tick').toHaveCount(0);
  await dialog().locator('[data-plan-save]').click();
  await said(`The ${year - 1} plan is open`);
  await expect(rowOf(year - 1), 'a blank plan has no category').toContainText('Categories: 0');
  await rowOf(year - 1)
    .locator('a')
    .click();
  await page.waitForURL(/\/settings\/performance\/[0-9a-f-]{36}$/);
  await hydrated(page);
  await expect(page.locator('[data-plan-kpis]')).toContainText('This plan has no category yet.');
  await expect(page.locator('[data-kpi-add]'), 'so nothing can be made a KPI yet').toBeDisabled();

  // ------------------------------------------------------------------ a KPI is removed with a reason; its category stays
  await page.goto(`/settings/performance/${planId}`);
  await hydrated(page);
  await kpi('CONTRACT').locator('[data-kpi-act="remove"]').click();
  await expect(dialog(), 'removing names the KPI and says what stays').toContainText(
    'Remove Contract signed from the KPIs?',
  );
  await expect(dialog().getByRole('button', { name: 'Remove', exact: true }), 'and waits for a reason').toBeDisabled();
  await dialog().getByLabel('Reason').fill('Made up: not a KPI this year');
  await dialog().getByRole('button', { name: 'Remove', exact: true }).click();
  await said('Contract signed removed from the KPIs');
  await expect(kpi('CONTRACT'), 'the KPI is gone').toHaveCount(0);
  await expect(page.locator('[data-plan-targets] [data-target-row]'), 'with its targets').toHaveCount(0);
  await expect(page.locator('[data-category-entry="CONTRACT"]').first(), 'the category stays').toBeVisible();
});
