/**
 * Landing 80 (V674, V675) — My profile → Look in the browser (boards 53 and 55): a person tries Dark and Teal, sees both
 * in the preview while the app stays as it was, applies them, and wears them on every page from the server's first
 * paint and on a second device; Undo takes both back; Device follows the device in the same accent; Direct keeps its own
 * colours. Nobody else is touched. At 1440 and 375 px. Every value is made up.
 * With L80_SHOTS set to a folder, each view is saved there as a picture (for the builder's own look; nothing reads it).
 * Sabotage: tests/sabotage/landing-80-e2e.mjs.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { hydrated, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { makePerson, signIn, sql } from './support/stack';

const SHOTS = process.env.L80_SHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
const wears = (page: Page) =>
  page.evaluate(() => {
    const d = document.documentElement;
    return [d.dataset.theme, d.dataset.accent, getComputedStyle(d).getPropertyValue('--primary').trim().toLowerCase()];
  });
const stored = async (id: string) =>
  (
    await sql<{ theme: string | null; accent: string | null }>(
      `select theme, accent from core.person_profile where person_id = $1`,
      [id],
    )
  )[0];

test('a person tries a mode and an accent, applies them, and wears them everywhere; Undo takes both back', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const member = await makePerson();
  const other = await makePerson();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize(DESKTOP);
  await signIn(page, member.email, '/profile');
  await hydrated(page);
  await page.locator('[data-profile-look]').click();
  await expect(page).toHaveURL(/\/profile\/look$/);
  await hydrated(page);
  await shot(page, 'look-1440-before');

  await page.locator('[data-theme-card="dark"]').click();
  await page.locator('[data-accent-pick="teal"]').click();
  const preview = page.locator('[data-look-preview]');
  await expect(preview).toHaveAttribute('data-theme', 'dark');
  await expect(preview).toHaveAttribute('data-accent', 'teal');
  const button = await preview.getByText('Add task').evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(button, 'the preview is drawn in the accent being tried').toBe('rgb(15, 118, 110)');
  expect((await wears(page))[0], 'the app itself does not change yet').toBe('light');
  await shot(page, 'look-1440-trying');

  await page.locator('[data-look-apply]').click();
  await expect.poll(() => wears(page), 'the whole app wears them').toEqual(['dark', 'teal', '#0f766e']);
  await expect.poll(() => stored(member.id)).toEqual({ theme: 'dark', accent: 'teal' });
  await shot(page, 'look-1440-applied');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => stored(member.id), 'one Undo takes both back').toEqual({ theme: null, accent: null });
  await expect.poll(async () => (await wears(page)).slice(0, 2)).toEqual(['light', 'orange']);

  await page.locator('[data-theme-card="dark"]').click();
  await page.locator('[data-accent-pick="teal"]').click();
  await page.locator('[data-look-apply]').click();
  await expect.poll(() => stored(member.id)).toEqual({ theme: 'dark', accent: 'teal' });

  // a second device: the first bytes the server sends already carry both
  const second = await signedInAs(browser, member, '/my-day');
  const html = await (await second.page.goto('/my-day'))!.text();
  expect(html).toMatch(/<html[^>]*data-accent="teal"/);
  await hydrated(second.page);
  expect(await wears(second.page)).toEqual(['dark', 'teal', '#0f766e']);
  await shot(second.page, 'my-day-dark-teal');
  await second.context.close();

  const theirs = await signedInAs(browser, other, '/my-day');
  await hydrated(theirs.page);
  expect((await wears(theirs.page)).slice(0, 2), 'nobody else is touched').toEqual(['light', 'orange']);
  await theirs.context.close();

  // Device in the same accent, live with the device
  await page.locator('[data-theme-card="system"]').click();
  await page.locator('[data-look-apply]').click();
  await expect.poll(() => wears(page)).toEqual(['system', 'teal', '#0f766e']);
  const words = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-text').trim());
  const light = await words();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(words, 'the words of the accent are lighter once the device is dark').not.toBe(light);
  await page.emulateMedia({ colorScheme: 'light' });

  await page.locator('[data-theme-card="direct"]').click();
  await expect(page.locator('[data-look-own-colours]')).toHaveText('Direct keeps its own colours.');
  await page.locator('[data-look-cancel]').click();
  await expect(page.locator('[data-accent-pick="teal"]')).toHaveAttribute('aria-checked', 'true');
});

/** A slow server: the page's re-reads reach it only once `release` is called. */
async function slowReRead(page: Page) {
  let release = () => {};
  const go = new Promise<void>((r) => (release = r));
  let held = 0;
  await page.route('**/profile/look*', async (route) => {
    if (route.request().headers()['rsc']) {
      held++;
      await go;
    }
    await route.continue();
  });
  return { release, held: () => held };
}

test('an Undo pressed before the page has been read again still takes the look off the page', async ({ page }) => {
  const member = await makePerson();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize(DESKTOP);
  await signIn(page, member.email, '/profile/look');
  await hydrated(page);
  // the re-read after Apply is answered after the Undo, so every answer says what the first one said, and no answer
  // ever carries the look that was tried
  const slow = await slowReRead(page);
  await page.locator('[data-theme-card="dark"]').click();
  await page.locator('[data-accent-pick="teal"]').click();
  await page.locator('[data-look-apply]').click();
  await expect.poll(async () => (await wears(page)).slice(0, 2)).toEqual(['dark', 'teal']);
  await expect.poll(slow.held, 'the page is being read again').toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => stored(member.id)).toEqual({ theme: null, accent: null });
  slow.release();
  await expect
    .poll(async () => (await wears(page)).slice(0, 2), 'the page follows an Undo that overtook its re-read')
    .toEqual(['light', 'orange']);
  await expect(page.locator('[data-theme-card="light"]'), 'and so do the picks').toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.locator('[data-accent-pick="orange"]')).toHaveAttribute('aria-checked', 'true');
});

test('a mode picked while the page is still being read again after Apply stays picked', async ({ page }) => {
  const member = await makePerson();
  await page.setViewportSize(DESKTOP);
  await signIn(page, member.email, '/profile/look');
  await hydrated(page);
  const slow = await slowReRead(page);
  await page.locator('[data-theme-card="dark"]').click();
  await page.locator('[data-look-apply]').click();
  await expect.poll(slow.held, 'the page is being read again').toBeGreaterThan(0);
  await page.locator('[data-theme-card="direct"]').click();
  slow.release();
  await expect(page.locator('[data-theme-card="dark"]'), 'the page has been read again').toContainText('In use');
  await expect(page.locator('[data-theme-card="direct"]'), 'the later pick is kept').toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.locator('[data-look-cancel]').click();
  await expect(page.locator('[data-theme-card="dark"]')).toHaveAttribute('aria-checked', 'true');
});

test('on a phone the page reads as one column, every pick is a 44 px target and nothing scrolls sideways', async ({
  page,
}) => {
  const member = await makePerson();
  await page.setViewportSize(PHONE);
  await signIn(page, member.email, '/profile/look');
  await hydrated(page);
  const small = await page
    .locator('[data-theme-card], [data-accent-pick], [data-look-apply], [data-look-cancel]')
    .evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.textContent));
  expect(small).toEqual([]);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.locator('[data-accent-pick="plum"]').click();
  await shot(page, 'look-375');
  await page.locator('[data-look-apply]').click();
  await expect.poll(() => stored(member.id)).toEqual({ theme: null, accent: 'plum' });
  await expect.poll(async () => (await wears(page))[1]).toBe('plum');
});
