/**
 * Tracker row 196 (V900, V901; V96), by clicks: a person's page, tab Appraisal, lists the appraisals the reader may open:
 * for the person, their manager and an admin; a colleague is offered no such tab. And a name added to a list in Settings
 * and taken back with Undo can be added again. Every name is made up (rule 7). Sabotage: tests/sabotage/row-196.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { PHONE, sideways } from './support/landing-34';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));

test('the Appraisal tab lists a person’s appraisals, for those who may read them', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const admin = await makePerson({ admin: true });
  const boss = await makePerson();
  const owner = await makePerson();
  const mate = await makePerson();
  const tag = owner.id.slice(0, 8);
  await sql(`update core.person set manager_id = $2 where id = $1`, [owner.id, boss.id]);
  await signIn(page, admin.email, '/my-day');
  await hydrated(page);
  const ok = async (fn: string, args: Record<string, unknown>) => {
    const r = await callAs(page.context(), fn, args);
    expect(r.status, `${fn}: ${JSON.stringify(r.body)}`).toBe(200);
    return r.body as Record<string, unknown>;
  };
  const tpl = (await ok('appraisal_template_save', { p_id: null, p_name: `Made-up list ${tag}` })).id;
  const node = (p_values: Record<string, unknown>) =>
    ok('appraisal_template_node_save', { p_template: tpl, p_id: null, p_values });
  await node({ kind: 'section', code: 'S1', title_en: 'Made-up section', title_ar: 'قسم مختلق', weight: 100 });
  const item = { kind: 'item', parent: 'S1', code: 'A', title_en: 'Made-up deals', title_ar: 'صفقات مختلقة' };
  await node({ ...item, weight: 100, target: 100 });
  const name = `Made-up list ${tag}`;
  const cycle = await ok('appraisal_cycle_open', {
    p_template: tpl,
    p_name: name,
    p_starts: '2026-04-01',
    p_ends: '2027-03-31',
  });

  await page.goto(`/people/${owner.id}?tab=appraisal`);
  await hydrated(page);
  await expect(page.getByText('No appraisal here that you can open'), 'none yet, said in words').toBeVisible();
  const id = (await ok('appraisal_start', { p_cycle: cycle.id, p_person: owner.id })).id as string;

  for (const who of [admin, boss, owner]) {
    const ctx = await browser.newContext({ viewport: PHONE });
    const p = await ctx.newPage();
    await signIn(p, who.email, '/my-day');
    await p.goto(`/people/${owner.id}?tab=appraisal`);
    await hydrated(p);
    await expect(p.locator(`[data-person-appraisal="${id}"]`), 'their appraisal is listed').toContainText(name);
    expect(await sideways(p), 'nothing scrolls sideways at 375 px').toBeLessThanOrEqual(0);
    if (who === owner) {
      await p.getByRole('link', { name }).click();
      await expect(p).toHaveURL(new RegExp(`/appraisal/${id}`));
    }
    await ctx.close();
  }
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await signIn(p, mate.email, '/my-day');
  await p.goto(`/people/${owner.id}?tab=appraisal`);
  await hydrated(p);
  await expect(
    p.locator('main').getByRole('link', { name: 'Appraisal' }),
    'a colleague is offered no Appraisal tab',
  ).toHaveCount(0);
  await ctx.close();
});

test('a list name taken back with Undo can be added again', async ({ page }) => {
  const admin = await makePerson({ admin: true });
  const name = `Made up kind ${admin.id.slice(0, 6)}`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, admin.email, '/settings/finance');
  await hydrated(page);
  const list = page.locator('[data-list="commission_kind"]');
  const add = async () => {
    await list.getByRole('button', { name: 'Add entry' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name', { exact: true }).fill(name);
    await dialog.getByLabel('Name (Arabic)').fill('نوع تجربة');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(list.getByText(name)).toBeVisible();
  };
  await add();
  await page
    .locator('[data-sonner-toast][data-front="true"]')
    .getByRole('button', { name: 'Undo', exact: true })
    .click();
  await expect(list.getByText(name)).toHaveCount(0);
  await add();
});
