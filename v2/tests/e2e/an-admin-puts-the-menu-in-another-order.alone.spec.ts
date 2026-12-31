/**
 * V894 (tracker row 183) — an admin moves Reports up in Settings › Modules, on a PC and on a phone: after Save the menu
 * has the new order for them and for a member, who sees only what they saw before; the phone bar keeps its four pages and
 * More follows; Undo and "Starting order" bring the first order back. In Arabic it reads right to left. It runs alone:
 * the order is everyone's. With MENU_SHOTS set to a folder each view is saved there. Every person is made up.
 * Sabotage: tests/sabotage/menu-order.mjs.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { makePerson, signIn, sql } from './support/stack';
import { small } from './support/taps';

const SHOTS = process.env.MENU_SHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
const clear = () =>
  sql(`update core.setting set deleted_at = now()
       where key = 'app.menu_order' and deleted_at is null and value <> '[]'::jsonb`);
const START = ['my_day', 'overview', 'tasks', 'clients', 'pipeline', 'finance', 'kpis', 'reports'];
const FIRST = ['reports', ...START.slice(0, 7)];
const list = (page: Page) =>
  page.locator('[data-menu-entry]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.menuEntry));
const menu = (page: Page) =>
  page.locator('[data-drawer] a[href]').evaluateAll((all) => all.map((e) => e.getAttribute('href')!.split('?')[0]!));

test.beforeEach(clear);
test.afterEach(clear);

test('an admin puts Reports first, for everyone, and back again', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const admin = await makePerson({ admin: true });
  const member = await makePerson();
  const m = await signedInAs(browser, member, '/tasks');
  await m.page.setViewportSize(DESKTOP);
  await hydrated(m.page);
  const before = await menu(m.page);

  await page.setViewportSize(DESKTOP);
  await signIn(page, admin.email, '/settings/modules');
  await hydrated(page);
  expect(await list(page)).toEqual(START);
  const order = page.locator('[data-menu-order]');
  await expect(order.getByRole('button', { name: 'Save' }), 'nothing to save yet').toBeDisabled();
  await expect(order.getByRole('button', { name: 'Starting order' })).toBeDisabled();
  for (let i = 0; i < 7; i++) await order.getByRole('button', { name: 'Move Reports up' }).click();
  expect(await list(page)).toEqual(FIRST);
  // the keyboard: at the top the other arrow takes the place, and a pressed one keeps it as its row moves
  await expect(order.getByRole('button', { name: 'Move Reports down' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(order.getByRole('button', { name: 'Move Reports down' })).toBeFocused();
  await order.getByRole('button', { name: 'Move Reports up' }).click();
  await shot(page, 'menu-order-1440');
  await order.getByRole('button', { name: 'Save' }).click();
  await expect
    .poll(async () => (await menu(page)).indexOf('/reports') < (await menu(page)).indexOf('/tasks'))
    .toBe(true);
  await expect.poll(async () => (await menu(page)).at(-1), 'Settings stays last').toBe('/settings');

  await m.page.reload();
  await hydrated(m.page);
  const after = await menu(m.page);
  expect([...after].sort(), 'a member sees what they saw').toEqual([...before].sort());
  expect(after.indexOf('/reports'), 'in the new order').toBeLessThan(after.indexOf('/tasks'));

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => list(page), 'one Undo').toEqual(START);
  await m.context.close();
});

test('on a phone, and in Arabic: the arrows, Save and Starting order', async ({ page }) => {
  test.setTimeout(180_000);
  const admin = await makePerson({ admin: true });
  await page.setViewportSize(PHONE);
  await signIn(page, admin.email, '/settings/modules');
  await hydrated(page);
  const order = page.locator('[data-menu-order]');
  const bar = () =>
    page.locator('[data-bottom-bar] a[href]').evaluateAll((all) => all.map((e) => e.getAttribute('href')));
  const four = await bar();
  await expect(order.getByText('On the phone bar')).toHaveCount(4);
  for (let i = 0; i < 7; i++) await order.getByRole('button', { name: 'Move Reports up' }).click();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await small(page)).toEqual([]);
  await shot(page, 'menu-order-375');
  await order.getByRole('button', { name: 'Save' }).click();
  await expect(order.getByRole('button', { name: 'Save' })).toBeDisabled();
  await page.reload();
  await hydrated(page);
  expect(await list(page)).toEqual(FIRST);
  expect(await bar(), 'the bar keeps its pages').toEqual(four);
  await page.getByRole('button', { name: 'More' }).last().click();
  const more = page.getByRole('dialog').locator('a[href]');
  await expect(more.first(), 'More follows the order').toHaveAttribute('href', /^\/reports/);
  await shot(page, 'more-375');
  await page.keyboard.press('Escape');

  await readsArabic(admin.id);
  await withArabicOn(admin.id, 'the menu order in Arabic', async () => {
    await page.reload();
    await hydrated(page);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await order.getByRole('button', { name: 'الترتيب الأصلي' }).scrollIntoViewIfNeeded();
    await shot(page, 'menu-order-375-ar');
    await order.getByRole('button', { name: 'الترتيب الأصلي' }).click();
    await order.getByRole('button', { name: 'حفظ' }).click();
    await expect(order.getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await page.reload();
    await hydrated(page);
    expect(await list(page)).toEqual(START);
  });
});
