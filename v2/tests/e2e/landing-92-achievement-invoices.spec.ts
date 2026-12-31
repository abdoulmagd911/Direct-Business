/**
 * Landing 92 (V591 to V594), wide and at phone width: an achievement is taken out of the KPIs with a reason and counted
 * again, gets its impact level, and has an invoice linked by its number; what the invoice earned stands beside the KPI,
 * its number on Finance's list, and its achievement on the invoice's own page. Someone without Finance sees no invoice
 * on the same achievement. Every name and number is made up. With L92_SHOTS set to a folder each view is saved there.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { hydrated, rowNo } from './support/landing-32';
import { adminOfNewDepartment, cardOf, planInForce, riyadhToday } from './support/landing-62f';
import { callAs, makePerson, signIn, sql } from './support/stack';

async function shot(page: Page, name: string) {
  const dir = process.env.L92_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}

for (const phone of [false, true])
  test(`an achievement says whether it counts, its impact and its invoice ${phone ? 'at phone width' : 'on a wide screen'}`, async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    const { admin, deptId } = await adminOfNewDepartment();
    const other = await makePerson();
    await sql(`update core.person set department_id = $1, team_id = null where id = $2`, [deptId, other.id]);
    await sql(
      `insert into core.person_page_level (person_id, page_key, level, reason) values ($1, 'finance', 'none', 'made up: no Finance')`,
      [other.id],
    );
    await signIn(page, admin.email, '/my-day');
    await hydrated(page);
    const call = async (fn: string, args: Record<string, unknown>) => {
      const r = await callAs(page.context(), fn, args);
      expect(r.status, `${fn}: ${JSON.stringify(r.body)}`).toBe(200);
      return r.body as { id: string };
    };
    const plan = await planInForce(page, deptId);
    const month = `${riyadhToday().slice(0, 7)}-01`;
    const [category] = (await sql(
      `select id from perf.achievement_category where plan_id = $1 and code = 'PROBLEM' and deleted_at is null`,
      [plan],
    )) as { id: string }[];
    await call('target_save', {
      p_id: null,
      p_plan: plan,
      p_values: { category: category!.id, month, target_count: 4 },
    });
    const ref = rowNo();
    const invoice = await call('finance_row_add', {
      p_table: 'invoice',
      p_fields: { ref, kind: 'standalone', status: 'Fully Paid', created_on: riyadhToday(), total_sar: 1350 },
      p_reason: 'made up',
    });
    const a = await call('achievement_log', {
      p_values: { category: 'PROBLEM', title: 'Made-up fix for a client', happened_on: riyadhToday(), impact: 'low' },
    });

    // taken out of the KPIs with a reason, and its impact changed
    await page.goto(`/kpis/achievements/${a.id}`);
    await hydrated(page);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Impact' }).click();
    await page.getByRole('option', { name: 'High' }).click();
    await dialog.getByRole('checkbox', { name: 'Counts for KPI' }).click();
    await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
    await dialog.getByLabel('Why it does not count for KPI').fill('Made up: part of another one');
    await shot(page, `edit-${phone ? 'phone' : 'pc'}`);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Not in KPIs').first()).toBeVisible();
    await page.goto('/reports/kpi-pace');
    await expect(cardOf(page, plan, 'PROBLEM').locator('[data-pace-actual]')).toHaveText('0');

    // counted again
    await page.goto(`/kpis/achievements/${a.id}?tab=evidence`);
    await hydrated(page);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await dialog.getByRole('checkbox', { name: 'Counts for KPI' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Not in KPIs')).toHaveCount(0);

    // its invoice, by number
    const box = page.locator('[data-achievement-invoices]');
    await box.getByLabel('Link an invoice by its number').fill(ref);
    await box.locator(`[data-invoice-hit="${ref}"]`).click();
    const line = box.locator(`[data-achievement-invoice="${ref}"]`);
    await expect(line).toContainText('1,350');
    await expect(line).toContainText('Provisional');
    await shot(page, `evidence-${phone ? 'phone' : 'pc'}`);

    // beside the KPI, on Finance's list and on the invoice
    await page.goto('/reports/kpi-pace');
    const card = cardOf(page, plan, 'PROBLEM');
    await expect(card.locator('[data-pace-actual]')).toHaveText('1');
    await expect(card.locator('[data-pace-linked]')).toContainText('1,350');
    if (process.env.L92_SHOTS) {
      await card.scrollIntoViewIfNeeded();
      await shot(page, `pace-${phone ? 'phone' : 'pc'}`);
    }
    // the KPI's actual opens the achievements it counts, and the invoice's number opens the invoice (V861, V862)
    await card.locator('[data-pace-achievements]').click();
    await page.waitForURL(/\/kpis\/achievements\?/);
    await hydrated(page);
    await expect(page.locator('[data-achievements-active-filters]')).toContainText('Counted in the KPIs');
    await expect(page.locator('[data-achievement-row]')).toHaveCount(1);
    await page.locator(`[data-achievement-row="${a.id}"] a`).first().click();
    await page.waitForURL(new RegExp(`/kpis/achievements/${a.id}`));
    await page.goto(`/kpis/achievements/${a.id}?tab=evidence`);
    await hydrated(page);
    await page.locator(`[data-achievement-invoice="${ref}"] [data-achievement-invoice-open]`).click();
    await page.waitForURL(/\/finance\?/);
    await expect(page.locator('main').getByText(ref).filter({ visible: true }).first()).toBeVisible();
    await page.goto(`/finance/invoice/${invoice.id}`);
    await expect(page.locator('[data-invoice-achievements]')).toContainText('Made-up fix for a client');
    await shot(page, `invoice-${phone ? 'phone' : 'pc'}`);

    // someone without Finance opens the same achievement: nothing says it has an invoice
    const context = await browser.newContext({ viewport: page.viewportSize() });
    const theirs = await context.newPage();
    await signIn(theirs, other.email, '/my-day');
    await sql(`update perf.achievement set owner_id = $1 where id = $2`, [other.id, a.id]);
    await theirs.goto(`/kpis/achievements/${a.id}?tab=evidence`);
    await hydrated(theirs);
    await expect(theirs.locator('[data-tab="evidence"]')).toBeVisible();
    await expect(theirs.locator('[data-achievement-invoices]')).toHaveCount(0);
    await expect(theirs.getByText(ref)).toHaveCount(0);
    await context.close();
  });
