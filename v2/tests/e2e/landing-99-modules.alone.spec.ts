/**
 * Landing 99 (V513, V847 to V849; tracker row 32) — one on/off switch per module, in Settings. It runs alone: a switch
 * is for everyone. An admin switches Finance off by clicks, with a reason; for the admin and for a member, on a PC and on
 * a phone, it leaves the menu, the +, Ctrl K and the partner's page, and its address says so; Undo brings it back. With
 * Tasks off My day keeps its notes and loses its tasks, and with My day off the first page still opens. A member finds
 * no switches. With L99_SHOTS set to a folder each view is saved there. Every person is made up (rule 7).
 * Sabotage: tests/sabotage/landing-99-modules.mjs.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { makePerson, signIn, sql } from './support/stack';

const SHOTS = process.env.L99_SHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}
const allOn = () => sql(`delete from core.module_switch`);
const off = (key: string, by: string) =>
  sql(`insert into core.module_switch (module_key, enabled, reason, created_by) values ($1, false, 'Made up', $2)`, [
    key,
    by,
  ]);
const linksTo = (page: Page, route: string) =>
  page.locator(`a[href="${route}"], a[href^="${route}/"], a[href^="${route}?"]`);
const row = (page: Page, key: string) => page.locator(`[data-module="${key}"]`);

test.beforeEach(allOn);
test.afterEach(allOn);

test('an admin switches Finance off and on; everyone loses it and finds it again as it was', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  const member = await makePerson();
  const count = async () => (await sql<{ n: string }>(`select count(*) as n from finance.invoice`))[0]!.n;
  const before = await count();
  await page.setViewportSize(DESKTOP);
  await signIn(page, admin.email, '/settings/modules');
  await hydrated(page);
  await expect(page.locator('[data-module]'), 'one switch per module').toHaveCount(11);
  await shot(page, 'modules-1440');

  await row(page, 'finance').getByRole('switch').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('[data-reason-save]'), 'not without a reason').toBeDisabled();
  await dialog.locator('[data-reason]').fill('Made up: the figures are being checked');
  await shot(page, 'switch-off-1440');
  await dialog.locator('[data-reason-save]').click();
  await expect(row(page, 'finance').getByRole('switch')).not.toBeChecked();
  await expect(row(page, 'finance').locator('[data-module-off]')).toContainText('the figures are being checked');
  await expect(page.locator('[data-drawer] a[href="/finance"]'), 'gone from the menu at once').toHaveCount(0);
  await expect(
    page.locator('[data-drawer] a[href="/codes"]'),
    'Discount codes has its own switch and its own entry now',
  ).toHaveCount(1);

  const m = await signedInAs(browser, member, '/tasks');
  await hydrated(m.page);
  for (const [who, p] of [
    ['admin', page],
    ['member', m.page],
  ] as const)
    for (const [name, size] of [
      ['1440', DESKTOP],
      ['phone', PHONE],
    ] as const) {
      await p.setViewportSize(size);
      await p.goto('/finance');
      await expect(p.locator('[data-switched-off="finance"]'), `${who} ${name}: the address says so`).toBeVisible();
      await expect(p.getByText('Finance is switched off')).toBeVisible();
      expect(await sideways(p), `${who} ${name}: nothing off the side`).toBe(0);
      await expect(linksTo(p, '/finance'), `${who} ${name}: no way in is left`).toHaveCount(0);
      await shot(p, `off-${who}-${name}`);
    }
  await m.page.setViewportSize(DESKTOP);
  await m.page.goto('/tasks');
  await hydrated(m.page);
  await m.page.locator('[data-search]').first().click();
  await m.page.getByRole('dialog').getByRole('combobox').fill('Finance');
  await expect(m.page.getByRole('option', { name: /^Finance/ }), 'Ctrl K does not offer it').toHaveCount(0);
  await m.page.goto('/settings/modules');
  await expect(m.page.locator('[data-module-switches]'), 'a member finds no switches').toHaveCount(0);

  await page.goto(`/people/${member.id}`);
  await hydrated(page);
  await page.locator('[data-access-all]').first().click();
  await expect(page.locator('[data-page-off="finance"]'), 'switched off, not None to repair').toHaveText(
    'Switched off',
  );
  await shot(page, 'person-access-phone');

  await page.setViewportSize(DESKTOP);
  await page.goto('/settings/modules');
  await hydrated(page);
  await row(page, 'finance').getByRole('switch').click();
  await expect(page.locator('[data-drawer] a[href="/finance"]'), 'on again with one press').toHaveCount(1);
  await m.page.goto('/finance');
  await expect(m.page.locator('[data-switched-off]')).toHaveCount(0);
  expect(await count(), 'not one invoice was touched').toBe(before);
  await m.page.context().close();
});

test('Undo opens it again; without Tasks My day keeps its notes; without My day the first page opens', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const admin = await makePerson({ admin: true });
  const member = await makePerson();
  await page.setViewportSize(PHONE);
  await signIn(page, admin.email, '/settings/modules');
  await hydrated(page);
  await shot(page, 'modules-phone');
  expect(await sideways(page)).toBe(0);
  await row(page, 'pipeline').getByRole('switch').click();
  await page.locator('[data-reason]').fill('Made up');
  await page.locator('[data-reason-save]').click();
  await expect(row(page, 'pipeline').getByRole('switch')).not.toBeChecked();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'pipeline').getByRole('switch'), 'Undo').toBeChecked();

  await off('tasks', admin.id);
  await page.context().clearCookies();
  await signIn(page, member.email, '/my-day');
  await hydrated(page);
  await expect(page.locator('[data-todays-three]'), 'no tasks on My day').toHaveCount(0);
  await expect(page.locator('[data-starred]')).toHaveCount(0);
  await expect(page.locator('[data-state="failed"]'), 'and nothing broken').toHaveCount(0);
  await shot(page, 'my-day-without-tasks-phone');

  await off('my_day', admin.id);
  await page.goto('/');
  await expect(page).not.toHaveURL(/my-day/);
  await expect(page.locator('[data-switched-off]'), 'the first page that opens').toHaveCount(0);
});

test('in Arabic, on a PC and on a phone', async ({ page }) => {
  test.setTimeout(120_000);
  const admin = await makePerson({ admin: true });
  await withArabicOn(admin.id, 'Made up: the switches in Arabic', async () => {
    await readsArabic(admin.id);
    await off('tasks', admin.id);
    await signIn(page, admin.email, '/settings/modules');
    for (const [name, size] of [
      ['1440', DESKTOP],
      ['phone', PHONE],
    ] as const) {
      await page.setViewportSize(size);
      await page.goto('/settings/modules');
      await hydrated(page);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(row(page, 'tasks').locator('[data-module-off]')).toContainText('متوقفة منذ');
      expect(await sideways(page), `${name}: nothing off the side`).toBe(0);
      await shot(page, `modules-ar-${name}`);
      await page.goto('/tasks');
      await expect(page.getByText('متوقفة عن الجميع')).toBeVisible();
      await shot(page, `off-ar-${name}`);
    }
  });
});
