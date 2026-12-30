/**
 * Landing 83 (V735 to V737) — the weekend days, the weekly review day and the sign-in lock are changed by an admin by
 * clicks, and the other screens follow. It runs alone: each of the three is one setting for everyone. What was there is
 * put back at the end. Every value is made up.
 *  1. Wide: the weekend and the review day are changed on Settings → Tasks; another person's My day marks the new
 *     review day, and quick capture names the next working day.
 *  2. On a phone: the lock says how far each number goes, refuses one past it, saves, is in Activity, and the sign-in
 *     page locks a made-up person after the new number of tries and says the new minutes.
 *  3. In Arabic, on a phone: the three read in Arabic and nothing runs sideways.
 * The rules themselves: DAYS-01, RVDAY-01, LOCK-04. With L83_SHOTS set to a folder, each view is saved there.
 * Sabotage: tests/sabotage/landing-83-e2e.mjs.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { openCapture } from './support/capture';
import { hydrated, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { makePerson, signIn, sql } from './support/stack';

test.skip(process.env.SIGN_IN_METHOD === 'code', 'the code door is on instead');

const KEYS = ['work.weekend_days', 'work.review_day', 'auth.sign_in_lock'];
const SHOTS = process.env.L83_SHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}
const card = (page: Page, key: string) => page.locator(`[data-setting="${key}"]`);
const dialog = (page: Page) => page.getByRole('dialog');
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
/** The weekday in Riyadh, `on` days from today: 0 is Sunday. */
const riyadhWeekday = (on = 0) => new Date(Date.now() + 3 * 3_600_000 + on * 86_400_000).getUTCDay();

/** The settings that stood before the case, put back whatever happens in it. */
async function putBack(run: () => Promise<void>) {
  const before = (
    await sql<{ id: string }>(`select id from core.setting where key = any ($1) and deleted_at is null`, [KEYS])
  ).map((r) => r.id);
  try {
    await run();
  } finally {
    await sql(
      `update core.setting set deleted_at = now() where key = any ($1) and deleted_at is null and not (id = any ($2::uuid[]))`,
      [KEYS, before],
    );
    await sql(`update core.setting set deleted_at = null where id = any ($1::uuid[]) and deleted_at is not null`, [
      before,
    ]);
  }
}

test('wide: an admin changes the weekend and the review day by clicks; another person’s My day follows', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  const member = await makePerson();
  // The days after today are made the weekend, and today the review day. On a Thursday that is what already stands (Save
  // stays shut on it), so the weekend is made a day longer and the review day is moved off today instead.
  const thursday = riyadhWeekday() === 4;
  const daysOff = thursday ? 3 : 2;
  const off = Array.from({ length: daysOff }, (_, i) => DAYS[riyadhWeekday(i + 1)]!);
  const review = NAMES[riyadhWeekday(thursday ? 1 : 0)]!;
  await putBack(async () => {
    await page.setViewportSize(DESKTOP);
    await signIn(page, admin.email, '/settings/work');
    await hydrated(page);
    await expect(card(page, KEYS[0]!).locator('[data-setting-value]'), 'it starts as it was').toHaveText(
      'Friday · Saturday',
    );
    await expect(card(page, KEYS[1]!).locator('[data-setting-value]')).toHaveText('Thursday');

    await card(page, KEYS[0]!).locator('[data-setting-change]').click();
    for (const [i, day] of DAYS.entries())
      await dialog(page).getByRole('checkbox', { name: NAMES[i]!, exact: true }).setChecked(off.includes(day));
    await expect(dialog(page).getByText('Department', { exact: true }), 'one weekend for everyone').toHaveCount(0);
    await dialog(page).getByLabel('Reason').fill('made up: the weekend moves');
    await shot(page, 'weekend-1440');
    await dialog(page).locator('[data-setting-save]').click();
    await expect(dialog(page)).toHaveCount(0);

    await card(page, KEYS[1]!).locator('[data-setting-change]').click();
    await dialog(page).getByRole('combobox').first().click();
    await page.getByRole('option', { name: review, exact: true }).click();
    await dialog(page).getByLabel('Reason').fill('made up: the review moves');
    await dialog(page).locator('[data-setting-save]').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(card(page, KEYS[1]!).locator('[data-setting-value]')).toHaveText(review);
    await shot(page, 'work-settings-1440');

    const m = await signedInAs(browser, member, '/my-day');
    await hydrated(m.page);
    await expect(m.page.locator('[data-week-door]').first(), `${review} is the review day`).toHaveAttribute(
      'data-week-door-thursday',
      thursday ? 'false' : 'true',
    );
    await openCapture(m.page);
    await m.page.locator('[data-quick-kind="reminder"]').click();
    await expect(m.page.locator('[data-when-chip="tomorrow"]'), 'the first day after the new weekend').toHaveText(
      NAMES[riyadhWeekday(daysOff + 1)]!,
    );
    await shot(m.page, 'capture-1440');
    await m.page.context().close();
  });
});

test('on a phone: the lock is changed inside its limits, is in Activity, and the sign-in page obeys it', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  const locked = await makePerson();
  await putBack(async () => {
    await page.setViewportSize(PHONE);
    await signIn(page, admin.email, '/settings/org?tab=access');
    await hydrated(page);
    const lock = card(page, KEYS[2]!);
    await expect(lock.locator('[data-setting-value]')).toHaveText(
      'Wrong passwords: 5 · Attempts at most: 20 · Minutes locked: 15',
    );
    await lock.locator('[data-setting-change]').click();
    const save = dialog(page).locator('[data-setting-save]');
    await dialog(page).getByLabel('Reason').fill('made up: a shorter fuse');
    await dialog(page).getByLabel('Wrong passwords (3 to 10)').fill('2');
    await expect(save, 'below the floor').toBeDisabled();
    await dialog(page).getByLabel('Wrong passwords (3 to 10)').fill('3');
    await dialog(page).getByLabel('Minutes locked (10 to 60)').fill('61');
    await expect(save, 'above the ceiling').toBeDisabled();
    await dialog(page).getByLabel('Minutes locked (10 to 60)').fill('25');
    expect(await sideways(page), 'nothing runs sideways').toBeLessThanOrEqual(0);
    await shot(page, 'lock-375');
    await save.click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(lock.locator('[data-setting-value]')).toHaveText(
      'Wrong passwords: 3 · Attempts at most: 20 · Minutes locked: 25',
    );
    await page.goto('/activity?tab=settings');
    await expect(page.getByText('made up: a shorter fuse').first(), 'the change is in Activity').toBeVisible();
    await expect(page.locator('[data-activity-settings]'), 'in words').toContainText(
      'Wrong passwords: 3 · Attempts at most: 20 · Minutes locked: 25',
    );
    await shot(page, 'activity-375');

    const door = await (await browser.newContext({ viewport: PHONE })).newPage();
    await door.goto('/sign-in');
    const said = door.getByRole('main').getByRole('alert');
    for (let n = 1; n <= 3; n++) {
      await door.getByLabel('Work email').fill(locked.email);
      await door.getByLabel('Password', { exact: true }).fill(`Not-the-password-${n}`);
      await door.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(said, `try ${n}`).toHaveText(
        n < 3
          ? "That email and password don't match. Try again or ask your admin to reset it."
          : 'Too many attempts. Try again in 25 minutes or ask your admin.',
      );
      await expect
        .poll(
          async () =>
            (
              await sql<{ n: number }>(`select count(*)::int as n from core.sign_in_log where email = $1`, [
                locked.email,
              ])
            )[0]!.n,
        )
        .toBe(n);
    }
    await shot(door, 'sign-in-375');
    await door.context().close();
  });
});

test('in Arabic, on a phone: the three read in Arabic and nothing runs sideways', async ({ page }) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  await readsArabic(admin.id);
  await withArabicOn(admin.id, 'landing-83 e2e', async () => {
    await page.setViewportSize(PHONE);
    await signIn(page, admin.email, '/settings/work');
    await hydrated(page);
    await expect(card(page, KEYS[0]!).locator('[data-setting-value]')).toHaveText('الجمعة · السبت');
    await expect(card(page, KEYS[1]!).locator('[data-setting-value]')).toHaveText('الخميس');
    await card(page, KEYS[0]!).locator('[data-setting-change]').click();
    await expect(dialog(page).getByRole('checkbox', { name: 'الأحد' })).toBeVisible();
    expect(await sideways(page), 'nothing runs sideways').toBeLessThanOrEqual(0);
    await shot(page, 'weekend-375-ar');
    await page.goto('/settings/org?tab=access');
    await hydrated(page);
    await card(page, KEYS[2]!).locator('[data-setting-change]').click();
    expect(await dialog(page).innerText(), 'no English word in the box').not.toMatch(/[A-Za-z]{3,}/);
    expect(await sideways(page), 'nothing runs sideways').toBeLessThanOrEqual(0);
    await shot(page, 'lock-375-ar');
  });
});
