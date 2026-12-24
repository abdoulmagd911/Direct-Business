/**
 * Row 48 — a client's own credit limit on its record, on the real stack (V589, V590):
 *   a postpaid client with none of its own shows the limit of every postpaid client; a head of department gives it its
 *   own, with who approved it and why; Undo takes it back; 0 reads "Prepaid only";
 *   a manager reads it and is offered no change. In Arabic, on a phone: row-48-arabic.alone.spec.ts.
 * The database decides (CRL-01). Every value is made up. Sabotages: tests/sabotage/row-48.mjs (the unit test).
 */
import { expect, test, type Page } from '@playwright/test';
import { sql } from './support/stack';
import { doorOf, hydrated, personAs, seedOrg, signedInAs } from './support/landing-32';

const field = (page: Page) => page.locator('[data-own-credit-limit]:visible').first();

async function setLimit(page: Page, amount: string, approver: string) {
  await page.locator('[data-credit-limit-change-own]:visible').first().click();
  const form = page.locator('[data-own-credit-limit-form]');
  await expect(form).toBeVisible();
  const save = page.locator('[data-own-credit-limit-save]');
  await expect(save, 'nothing is saved without an amount, an approver and a reason').toBeDisabled();
  await form.getByLabel('Limit in SAR').fill(amount);
  await form.getByLabel('Approved by').click();
  await page.getByRole('option', { name: approver }).first().click();
  await expect(save).toBeDisabled();
  await form.getByLabel('Reason').fill('Made up: agreed for the test');
  await save.click();
  await expect(form).toHaveCount(0);
}

test("a client's own credit limit is seen, set, undone and read by role", async ({ browser }) => {
  test.setTimeout(240_000);
  const head = await personAs('head');
  const [named] = await sql<{ name: string }>(`select full_name_en as name from core.person where id = $1`, [head.id]);
  const me = await signedInAs(browser, head);
  const org = await seedOrg(doorOf(me.context), 'Credit');
  await me.page.goto(`/partners/${org.id}`);
  await hydrated(me.page);

  await expect(field(me.page)).toHaveAttribute('data-own-credit-limit', 'company');
  await expect(field(me.page)).toContainText('The limit for every postpaid partner');
  await expect(field(me.page)).toContainText('SAR');

  await setLimit(me.page, '50000', named!.name);
  await expect(field(me.page)).toHaveAttribute('data-own-credit-limit', 'own');
  await expect(field(me.page)).toContainText('50,000');
  await expect(field(me.page)).toContainText('approved by');

  await me.page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(field(me.page), 'Undo takes the limit back').toHaveAttribute('data-own-credit-limit', 'company');

  await setLimit(me.page, '0', named!.name);
  await expect(field(me.page)).toContainText('Prepaid only');
  if (process.env.SHOTS) await me.page.screenshot({ path: `${process.env.SHOTS}/pc.png` });

  // a manager reads it, and is offered no change
  const manager = await signedInAs(browser, await personAs('manager'));
  await manager.page.goto(`/partners/${org.id}`);
  await hydrated(manager.page);
  await expect(field(manager.page)).toContainText('Prepaid only');
  await expect(manager.page.locator('[data-credit-limit-change-own]')).toHaveCount(0);

  await me.context.close();
  await manager.context.close();
});
