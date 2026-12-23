/**
 * Landing 62d — the appraisal's set-up, by clicks (the owner's orders of 22 Dec 2026; V669). An admin builds a whole
 * set-up on the screen with no code and no database hand: adds a template that starts with the starting sections
 * (70 / 25 / 5), adds items (a new item takes the 120 % cap), is refused an empty form in words, moves an item up,
 * edits one, hides a section, removes an item; opens a cycle for an appraisal year and sees the hidden section left
 * out; shows it again, takes the template again and sees it back; edits the cycle's pass mark and corrects an item of
 * it; reads the section weights on the Scoring view; edits and saves the grade bands, and is stopped in words when two
 * run into each other; adds and removes a points table; reads the starting values back and finds them editable as rows
 * in Settings. A manager is refused the view and is not offered its tab. Nothing scrolls sideways at a phone's width.
 * Every name and number is made up (rule 7). Sabotage: tests/sabotage/landing-62d-e2e.mjs.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { PHONE, sideways } from './support/landing-34';
import { makePerson, signIn } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
const DESK = { width: 1440, height: 900 };

test('an admin builds the appraisal set-up by clicks, and nobody else may', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const admin = await makePerson({ admin: true });
  const boss = await makePerson();
  const tag = admin.id.slice(0, 8);
  const tplName = `Made-up template ${tag}`;
  const cycleName = `Made-up ${tag}`;

  await page.setViewportSize(DESK);
  await signIn(page, admin.email, '/my-day');
  await hydrated(page);
  const goto = async (part: string) => {
    await page.goto(`/appraisal/setup?part=${part}`);
    await hydrated(page);
    await expect(page.locator(`[data-setup-part="${part}"]`)).toBeVisible();
  };
  const dialog = () => page.getByRole('dialog');
  const node = (code: string, within: Locator = page.locator(`[data-setup-template="${tplName}"]`)) =>
    within.locator(`[data-setup-node="${code}"]`);
  const choose = async (label: string, option: string | RegExp) => {
    await dialog().getByLabel(label).click();
    await page.getByRole('option', { name: option }).click();
  };
  const saved = (words: string) => expect(page.getByText(words, { exact: true }).last()).toBeVisible();

  // ------------------------------------------------------------------ the tab, and a template from the starting sections
  await page.goto('/appraisal/scoring');
  await hydrated(page);
  await page.getByRole('link', { name: 'Set-up', exact: true }).click();
  await page.waitForURL(/\/appraisal\/setup/);
  await hydrated(page);
  await page.locator('[data-setup-goto="templates"]').click();
  await page.waitForURL(/part=templates/);
  await hydrated(page);
  await page.locator('[data-setup-add="template"]').click();
  await dialog().getByLabel('Template name').fill(tplName);
  await expect(dialog().getByRole('checkbox'), 'a new template starts with the starting sections').toBeChecked();
  await dialog().locator('[data-setup-save="template"]').click();
  const tpl = page.locator(`[data-setup-template="${tplName}"]`);
  await expect(tpl, 'the new template is the one shown').toBeVisible();
  await expect(node('KPI').locator('[data-setup-weight]'), 'the first section is worth 70').toHaveText('70');
  await expect(node('COMP').locator('[data-setup-weight]')).toHaveText('25');
  await expect(node('VAL').locator('[data-setup-weight]')).toHaveText('5');
  await expect(tpl.locator('[data-setup-total]'), 'the sections add up to 100').toContainText('100');

  // ------------------------------------------------------------------ items: refused empty, added, moved, edited, hidden, removed
  await node('KPI').locator('[data-setup-act="add-item"]').click();
  await dialog().locator('[data-setup-save="node"]').click();
  await expect(dialog().getByText('This is needed').first(), 'an empty form is refused in words').toBeVisible();
  await expect(dialog(), 'and stays open').toBeVisible();
  await expect(node('K1'), 'nothing was added').toHaveCount(0);
  const fillItem = async (code: string, title: string, weight: string, target?: string) => {
    await dialog().getByLabel('Name in English').fill(title);
    await dialog().getByLabel('Name in Arabic').fill(`${title} بالعربية`);
    await dialog().getByLabel('Code').fill(code);
    await dialog().getByLabel('Weight').fill(weight);
    if (target) await dialog().getByLabel('Target').fill(target);
  };
  await expect(dialog().getByLabel('Cap, %'), 'a new item starts with the 120 % cap').toHaveValue('120');
  await fillItem('K1', `Made-up deals ${tag}`, '60', '100');
  await dialog().getByLabel('Unit').fill('deals');
  await dialog().locator('[data-setup-save="node"]').click();
  await expect(node('K1').locator('[data-setup-target]'), 'the item is in the tree with its target').toHaveText(
    '100 deals',
  );
  await expect(node('K1').locator('[data-setup-cap]')).toHaveText('Capped at 120%');

  await node('KPI').locator('[data-setup-act="add-item"]').click();
  await fillItem('K2', `Made-up visits ${tag}`, '40', '20');
  await dialog().locator('[data-setup-save="node"]').click();
  await expect(node('K2')).toBeVisible();
  const order = () =>
    tpl.locator('[data-setup-node]').evaluateAll((els) => els.map((e) => e.getAttribute('data-setup-node')));
  expect(await order(), 'a new item lands last under its section').toEqual(['KPI', 'K1', 'K2', 'COMP', 'VAL']);
  await node('K2').locator('[data-setup-act="up"]').click();
  await expect.poll(order, { message: 'Move up puts it first' }).toEqual(['KPI', 'K2', 'K1', 'COMP', 'VAL']);
  await expect(node('K2').locator('[data-setup-act="up"]'), 'the first does not move further up').toBeDisabled();

  await node('K1').locator('[data-setup-act="edit"]').click();
  await expect(dialog().getByLabel('Name in English'), 'the form reads the item back').toHaveValue(
    `Made-up deals ${tag}`,
  );
  await dialog().getByLabel('Weight').fill('50');
  await dialog().locator('[data-setup-save="node"]').click();
  await expect(node('K1').locator('[data-setup-weight]'), 'an edit is saved').toHaveText('50');

  await node('COMP').locator('[data-setup-act="add-item"]').click();
  await fillItem('C1', `Made-up teamwork ${tag}`, '100');
  await choose('How it is scored', 'Rating');
  await dialog().getByLabel('Rating out of').fill('5');
  await dialog().locator('[data-setup-save="node"]').click();
  await expect(node('C1'), 'an item scored by a rating says so').toContainText('Rating out of 5');

  await node('VAL').locator('[data-setup-act="hide"]').click();
  await expect(node('VAL').locator('[data-setup-hidden]'), 'a hidden section is marked').toBeVisible();
  await expect(tpl.locator('[data-setup-total]'), 'and left out of the total').toContainText('95');

  await node('K2').locator('[data-setup-act="remove"]').click();
  await expect(page.getByRole('alertdialog'), 'removing asks first and names the item').toContainText(
    `Remove Made-up visits ${tag}?`,
  );
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(node('K2'), 'the removed item is gone').toHaveCount(0);

  // ------------------------------------------------------------------ a cycle: opened, hidden section left out, refreshed, edited, corrected
  await goto('cycles');
  await page.locator('[data-setup-add="cycle"]').click();
  await expect(dialog().locator('[data-setup-starts]'), 'a new cycle starts on a 1 April').toHaveValue(/^1 Apr \d{4}$/);
  await expect(dialog().locator('[data-setup-ends]'), 'and ends on a 31 March').toHaveValue(/^31 Mar \d{4}$/);
  await choose('Template', tplName);
  await dialog().getByLabel('Cycle name').fill(cycleName);
  await dialog().locator('[data-setup-save="cycle"]').click();
  const cy = page.locator(`[data-setup-cycle="${cycleName}"]`);
  await expect(cy.locator('[data-setup-pass]'), 'the cycle takes the starting pass mark').toHaveText('70%');
  await expect(cy.locator('[data-setup-started]')).toHaveText('0 started · 0 locked');
  await cy.locator('[data-setup-act="items"]').click();
  await expect(node('K1', cy), "the cycle holds the template's items").toBeVisible();
  await expect(node('VAL', cy), 'but not the hidden section').toHaveCount(0);

  await goto('templates');
  if ((await page.locator(`[data-setup-pick="${tplName}"]`).count()) > 0)
    await page.locator(`[data-setup-pick="${tplName}"]`).click();
  await node('VAL').locator('[data-setup-act="show"]').click();
  await expect(node('VAL').locator('[data-setup-hidden]'), 'shown again').toHaveCount(0);
  await goto('cycles');
  await cy.locator('[data-setup-act="refresh"]').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Take the template again', exact: true }).click();
  await saved('Template taken again');
  await cy.locator('[data-setup-act="items"]').click();
  await expect(node('VAL', cy), 'a refreshed cycle has the section back').toBeVisible();

  await cy.locator('[data-setup-act="edit-cycle"]').click();
  await dialog().getByLabel('Pass mark').fill('65');
  await dialog().locator('[data-setup-save="cycle"]').click();
  await expect(cy.locator('[data-setup-pass]'), 'the pass mark of the cycle is changed').toHaveText('65%');

  await node('K1', cy).locator('[data-setup-act="edit"]').click();
  await expect(dialog().getByLabel('Code'), "a cycle's item does not ask its code").toHaveCount(0);
  await dialog().getByLabel('Target').fill('200');
  await dialog().locator('[data-setup-save="node"]').click();
  await expect(node('K1', cy).locator('[data-setup-target]'), "the cycle's item is corrected").toHaveText('200 deals');

  // a cycle opened by mistake is removed
  await page.locator('[data-setup-add="cycle"]').click();
  await choose('Template', tplName);
  await dialog().getByLabel('Cycle name').fill(`Mistake ${tag}`);
  await dialog().locator('[data-setup-save="cycle"]').click();
  const oops = page.locator(`[data-setup-cycle="Mistake ${tag}"]`);
  await oops.locator('[data-setup-act="remove-cycle"]').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(oops, 'a cycle with nobody started is removed').toHaveCount(0);

  // the Scoring view reads the weights and sends an admin back here
  await page.goto('/appraisal/scoring');
  await hydrated(page);
  // with more than one cycle the banner offers them; with one, it is already the one shown
  const pick = page.locator('[data-appraisal-cycles]').getByRole('link', { name: cycleName, exact: true });
  if ((await pick.count()) > 0) {
    await pick.click();
    await page.waitForURL(/cycle=/);
    await hydrated(page);
  }
  await expect(page.locator('[data-appraisal-cycle]')).toHaveAttribute('data-appraisal-cycle', cycleName);
  await expect(page.locator('[data-section-weight="KPI"]'), 'the Scoring view shows the section weights').toContainText(
    '70%',
  );
  await page.locator('[data-appraisal-edit-setup]').click();
  await page.waitForURL(/\/appraisal\/setup/);
  await hydrated(page);

  // ------------------------------------------------------------------ grade bands
  await goto('bands');
  const bands = page.locator('[data-setup-part="bands"]');
  while ((await bands.locator('[data-setup-band]').count()) > 0)
    await bands.locator('[data-setup-act="remove-band"]').first().click();
  await expect(bands.locator('[data-setup-bands-problem="empty"]'), 'no band at all is refused in words').toContainText(
    'Add at least one band',
  );
  const band = async (i: number, label: string, from: string, to: string) => {
    await bands.locator('[data-setup-add="band"]').click();
    const row = bands.locator(`[data-setup-band="${i}"]`);
    await row.getByLabel('Grade').fill(label);
    await row.getByLabel('From, %').fill(from);
    await row.getByLabel('To, %').fill(to);
  };
  await band(0, 'Made-up Low', '0', '69.99');
  await band(1, 'Made-up Good', '60', '100');
  await expect(
    bands.locator('[data-setup-bands-problem="overlap"]'),
    'two bands that run into each other are refused',
  ).toContainText('Two bands run into each other');
  await expect(bands.locator('[data-setup-save="bands"]'), 'and Save is shut').toBeDisabled();
  await bands.locator('[data-setup-band="1"]').getByLabel('From, %').fill('70');
  await expect(bands.locator('[data-setup-bands-problem]')).toHaveCount(0);
  await expect(bands.locator('[data-setup-save="bands"]'), 'bands that hold together can be saved').toBeEnabled();
  await bands.locator('[data-setup-save="bands"]').click();
  await saved('Saved');
  await page.reload();
  await hydrated(page);
  await expect(bands.locator('[data-setup-band="1"]').getByLabel('Grade'), 'the bands are read back').toHaveValue(
    'Made-up Good',
  );
  await expect(bands.locator('[data-setup-bands-starting]'), 'and are no longer the starting ones').toHaveCount(0);

  // ------------------------------------------------------------------ a points table: added, read back, removed
  await goto('points');
  const key = `t${tag}`;
  await page.locator('[data-setup-add="points"]').click();
  await dialog().locator('[data-setup-save="points"]').click();
  await expect(
    dialog().getByText('This is needed').first(),
    'a points table with no name is refused in words',
  ).toBeVisible();
  await dialog().getByLabel('Name in English').fill(`Made-up points ${tag}`);
  await dialog().getByLabel('Name in Arabic').fill(`نقاط ${tag}`);
  await dialog().getByLabel('Key').fill(key);
  await dialog().getByLabel('Full marks').fill('10');
  await dialog().locator('[data-setup-add="points-row"]').click();
  await dialog().locator('[data-setup-points-row="1"]').getByLabel('From, %').fill('100');
  await dialog().locator('[data-setup-points-row="1"]').getByLabel('Points').fill('10');
  await dialog().locator('[data-setup-save="points"]').click();
  const table = page.locator(`[data-setup-points="${key}"]`);
  await expect(table, 'the points table is listed with its bands').toContainText('0% → 0 · 100% → 10');
  await expect(table.locator('[data-setup-used]')).toHaveText('No item uses it');
  await table.locator('[data-setup-act="remove-points"]').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(table, 'and removed while nothing uses it').toHaveCount(0);

  // ------------------------------------------------------------------ the starting values, and where they are changed
  await goto('starting');
  await expect(page.locator('[data-setup-start="item_cap_pct"]'), 'the starting cap is read back').toHaveText('120%');
  await expect(page.locator('[data-setup-start="section_weights"]')).toContainText('KPIs 70');
  await page.locator('[data-setup-change-starting]').click();
  await page.waitForURL(/\/settings\/performance/);
  await hydrated(page);
  await expect(
    page.locator('[data-targets]'),
    'the plans stay on Settings → Targets, above its settings',
  ).toBeVisible();
  const weights = page.locator('[data-setting="appraisal.section_weights"]');
  await weights.locator('[data-setting-change]').click();
  await expect(
    dialog().locator('[data-setting-rows="appraisal.section_weights"] [data-setting-row]'),
    'the starting sections are edited as rows, one per section',
  ).toHaveCount(3);
  await dialog().locator('[data-setting-row-add]').click();
  await expect(dialog().locator('[data-setting-row]'), 'a row is added by a click').toHaveCount(4);
  await expect(dialog().locator('[data-setting-save]'), 'and Save waits until the new row is filled').toBeDisabled();
  await dialog().locator('[data-setting-row-remove="3"]').click();
  await expect(dialog().locator('[data-setting-row]')).toHaveCount(3);
  await page.keyboard.press('Escape');

  // ------------------------------------------------------------------ a phone: every part, nothing sideways
  await page.setViewportSize(PHONE);
  for (const part of ['cycles', 'templates', 'bands', 'points', 'starting']) {
    await goto(part);
    expect(await sideways(page), `${part} does not scroll sideways on a phone`).toBeLessThanOrEqual(0);
  }
  await goto('templates');
  if ((await page.locator(`[data-setup-pick="${tplName}"]`).count()) > 0)
    await page.locator(`[data-setup-pick="${tplName}"]`).click();
  await node('K1').locator('[data-setup-act="edit"]').click();
  await expect(dialog().getByLabel('Weight'), 'the form opens on a phone').toBeVisible();
  expect(await sideways(page), 'the form does not scroll sideways on a phone').toBeLessThanOrEqual(0);
  await dialog().getByRole('button', { name: 'Cancel', exact: true }).click();

  // ------------------------------------------------------------------ a manager is refused, and is not offered the tab
  const b = await browser.newContext({ viewport: DESK });
  const bp = await b.newPage();
  await signIn(bp, boss.email, '/my-day');
  await hydrated(bp);
  await bp.goto('/appraisal/setup');
  await hydrated(bp);
  await expect(bp.locator('[data-setup-parts]'), 'a manager does not get the set-up').toHaveCount(0);
  await expect(bp.getByText('You do not have access to Appraisal set-up', { exact: false }).first()).toBeVisible();
  await bp.goto('/appraisal/scoring');
  await hydrated(bp);
  await expect(bp.getByRole('link', { name: 'Set-up', exact: true }), 'nor its tab').toHaveCount(0);
  await b.close();
});
