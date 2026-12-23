/**
 * Landing 73 — phone and right-to-left (the November review, R41 and R42), on the real stack.
 * R42, in Arabic: the left arrow moves on to the next tab of the bell and to the next day of the date box's calendar
 * (the row and the week run right to left), and a toast sits at the left of the screen's foot.
 * R41, at 375 px in English and in Arabic: My profile's Devices table with three devices keeps every row, date and
 * Sign out inside the screen, and the page does not scroll sideways. (The Settings lists and the Discount codes rows
 * at 375 px are walked by landing-32-sweep.alone.spec.ts; My profile's page by the Landing 31 look walk.)
 * It switches Arabic on for the whole app, so it runs alone, after the others, and takes its turn with the other
 * Arabic specs (support/arabic.ts). Every value is made up. Sabotages: tests/sabotage/landing-73-e2e.mjs.
 */
import { type Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { readsArabic, withArabicOn } from './support/arabic';
import { signedInAs } from './support/landing-32';
import { makePerson, saveLanguage, signIn, sql, type TestPerson } from './support/stack';

/** A team member in a team: New task draws its form only for someone with a team to work in. */
async function memberWithTeam(): Promise<TestPerson> {
  const person = await makePerson();
  await sql(
    `insert into core.department (code, name_en, name_ar) values ('commercial', 'Test department', 'قسم تجريبي')
     on conflict (code) do nothing`,
  );
  await sql(
    `insert into core.team (department_id, code, name_en, name_ar, created_by)
     values ((select id from core.department where code = 'commercial'), 'test_tasks', 'Test tasks team', 'فريق مهام تجريبي', $1)
     on conflict (department_id, code) do nothing`,
    [person.id],
  );
  await sql(
    `update core.person set team_id = (select t.id from core.team t join core.department d on d.id = t.department_id
                                       where d.code = 'commercial' and t.code = 'test_tasks') where id = $1`,
    [person.id],
  );
  return person;
}

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("in Arabic the left arrow moves on — in the bell's tabs and in the date box — and a toast sits at the left", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  const member = await memberWithTeam();
  await withArabicOn(admin.id, 'Made-up reason: Landing 73 reads right to left', async () => {
    await readsArabic(member.id);
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, member.email, '/tasks/new');
    await hydrated(page);
    await expect(page.locator('html'), 'the page reads right to left').toHaveAttribute('dir', 'rtl');
    // V728: the shared choice boxes (and menus, below) lie the way the page reads
    await expect(page.locator('button[role="combobox"]').first(), 'a choice box reads right to left').toHaveAttribute(
      'dir',
      'rtl',
    );

    // the date box: a day in the middle of a month, then the calendar's own keys
    const due = page.locator('form[data-quick-add] input[name="due"]');
    await due.fill('2027-03-14');
    await due.blur();
    await page.locator('[data-due-calendar]').click();
    const grid = page.getByRole('grid');
    await expect(grid, "the date box's calendar opens").toBeVisible();
    const held = grid.locator('[role="gridcell"][tabindex="0"]');
    await expect(held, 'the chosen day holds the keyboard').toHaveText('14');
    await held.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(held, 'in Arabic the left arrow is the next day').toHaveText('15');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(held, 'and the right arrow the day before').toHaveText('13');
    await page.keyboard.press('ArrowDown');
    await expect(held, 'down is a week on, as in English').toHaveText('20');
    await page.keyboard.press('Escape');

    // the bell's tab row: three tabs, the first open
    await page.goto('/my-day');
    await hydrated(page);
    await page.locator('[data-profile-chip]').click();
    await expect(page.getByRole('menu'), 'an open menu reads right to left').toHaveAttribute('dir', 'rtl');
    await page.keyboard.press('Escape');
    await page.locator('[data-bell]').click();
    const tabs = page.getByRole('dialog').getByRole('tablist').getByRole('tab');
    await expect(tabs, 'the bell has its three tabs').toHaveCount(3);
    await expect(tabs.nth(0), 'the first tab is open').toHaveAttribute('aria-selected', 'true');
    await tabs.nth(0).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(tabs.nth(1), 'in Arabic the left arrow opens the next tab').toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(0), 'and the right arrow goes back').toHaveAttribute('aria-selected', 'true');
    // the next tab is drawn to the left of the first
    const [first, second] = await Promise.all([tabs.nth(0).boundingBox(), tabs.nth(1).boundingBox()]);
    expect(second!.x, 'the next tab is on the left').toBeLessThan(first!.x);
    await page.keyboard.press('Escape');

    // a toast: sign another device of the same person out from My profile
    const other = await signedInAs(browser, member, '/my-day');
    try {
      await page.goto('/profile');
      await hydrated(page);
      const others = page.locator('[data-device]:not([data-this-device]) [data-device-sign-out]');
      await expect(others, 'the other device is listed').toHaveCount(1);
      await others.first().click();
      // the toast itself: the list that holds the toasts has no height of its own (its toasts are laid over the page),
      // so a browser never calls that list visible — found when this spec first ran, at the merge rehearsal of 23 Dec
      const toaster = page.locator('[data-sonner-toaster]');
      await expect(page.locator('[data-sonner-toast]').first(), 'a toast says it').toBeVisible();
      await expect(toaster, "the toasts' corner in Arabic is the left").toHaveAttribute('data-x-position', 'left');
      await expect(toaster).toHaveAttribute('dir', 'rtl');
      const box = await page.locator('[data-sonner-toast]').first().boundingBox();
      expect(box!.x + box!.width / 2, 'the toast is in the left half of the screen').toBeLessThan(640);
    } finally {
      await other.context.close();
    }
  });
});

for (const locale of ['en', 'ar'] as const) {
  test(`at 375 px the Devices table keeps three devices inside the screen (${locale})`, async ({ page, browser }) => {
    test.setTimeout(240_000);
    const admin = await makePerson({ admin: true });
    const member = await makePerson();
    const walk = async () => {
      const second = await signedInAs(browser, member, '/my-day');
      const third = await signedInAs(browser, member, '/my-day');
      try {
        await page.setViewportSize({ width: 375, height: 812 });
        await signIn(page, member.email, '/profile');
        await hydrated(page);
        await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
        const rows = page.locator('[data-device]');
        await expect(rows, 'three devices').toHaveCount(3);
        expect(await sideways(page), 'the page does not scroll sideways').toBeLessThanOrEqual(0);
        const parts = await rows.evaluateAll((trs) =>
          trs.flatMap((tr) =>
            [tr, ...tr.querySelectorAll('[data-device-sign-out], [data-device-last-seen]')].map((el) => {
              const r = el.getBoundingClientRect();
              return {
                what: el.tagName.toLowerCase(),
                left: r.left,
                right: r.right,
                spill: el.tagName === 'TR' ? 0 : el.scrollWidth - el.clientWidth,
              };
            }),
          ),
        );
        expect(parts.length, 'each row with its date and its Sign out').toBe(9);
        for (const p of parts) {
          expect(p.left, `${p.what}: nothing starts off the screen`).toBeGreaterThanOrEqual(-0.5);
          expect(p.right, `${p.what}: nothing ends off the screen`).toBeLessThanOrEqual(375.5);
          expect(p.spill, `${p.what}: no words run out of their box`).toBeLessThanOrEqual(1);
        }
      } finally {
        await second.context.close();
        await third.context.close();
      }
    };
    if (locale === 'en') {
      await saveLanguage(member.id, 'en');
      await walk();
    } else {
      await withArabicOn(admin.id, 'Made-up reason: Landing 73 on a phone', async () => {
        await readsArabic(member.id);
        await walk();
      });
    }
  });
}
