/**
 * Landing 98 (V803) — the menu holds nine entries at most, and no page is lost: Projects stands under Tasks, Discount
 * codes under Finance, Appraisal under Achievements and Activity under the Overview. For an admin, a manager, a member
 * and a viewer, on a PC and on a phone: the menu is counted, every page the person may open is in it or behind a button
 * of a page in it, and a page under another one says so and leads back. A page closed to a person has no button, and a
 * start page that stands under another one still opens. Every person is made up (rule 7).
 * Sabotage: tests/sabotage/landing-98-menu.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { PHONE, sideways } from './support/landing-34';
import { hydrated } from './support/pipeline';
import { makePerson, signIn, sql, type TestPerson } from './support/stack';

const DESKTOP = { width: 1440, height: 900 };
const UNDER = [
  { page: 'projects', route: '/projects', above: '/tasks' },
  { page: 'codes', route: '/codes', above: '/finance' },
  { page: 'appraisal', route: '/appraisal', above: '/kpis' },
  { page: 'activity', route: '/activity', above: '/overview' },
];

async function personOf(role: string): Promise<TestPerson> {
  const person = await makePerson({ admin: role === 'admin' });
  if (role === 'manager' || role === 'viewer')
    await sql(`update core.person set role_id = (select id from core.role where key = $2) where id = $1`, [
      person.id,
      role,
    ]);
  return person;
}

const level = (person: TestPerson, page: string, to: string) =>
  sql(
    `insert into core.person_page_level (person_id, page_key, level, reason, created_by)
     values ($1, $2, $3, 'Made up: a level of their own', $1)`,
    [person.id, page, to],
  );

/** The addresses of the menu: the drawer's, or the phone bar's and More's. */
async function menuOf(page: Page, phone: boolean): Promise<string[]> {
  const hrefs = (sel: string) =>
    page.locator(sel).evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href')!));
  if (!phone) return hrefs('[data-drawer] a[href]:not([data-drawer-head] a)');
  const bar = await hrefs('[data-bottom-bar] a[href]');
  await page.locator('[data-bottom-more]').click();
  await expect(page.locator('[data-more-sheet]')).toBeVisible();
  const more = await hrefs('[data-more-sheet] a[href]');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-more-sheet]')).toHaveCount(0);
  return [...bar, ...more];
}

for (const role of ['admin', 'manager', 'member', 'viewer'])
  for (const [width, size] of [
    ['PC', DESKTOP],
    ['phone', PHONE],
  ] as const)
    test(`${role}, ${width}: nine entries at most, and every page under another one is reached from it`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(size);
      const person = await personOf(role);
      await signIn(page, person.email, '/my-day');
      await hydrated(page);
      const phone = width === 'phone';
      const menu = await menuOf(page, phone);
      expect(menu.length, menu.join(' ')).toBeLessThanOrEqual(9);

      let doors = 0;
      for (const u of UNDER) {
        await page.goto(u.route);
        await hydrated(page);
        if (await page.locator('[data-state="no-access"]').count()) {
          expect(menu, `${u.route} is closed and not in the menu`).not.toContain(u.route);
          continue;
        }
        // the page above it is closed to this person: it has its own place in the menu
        if (menu.includes(u.route)) {
          expect(menu, `${u.route} is not in the menu beside ${u.above}`).not.toContain(u.above);
          continue;
        }
        doors += 1;
        expect(menu, `${u.above} is in the menu`).toContain(u.above);
        const back = page.locator(`[data-crumbs] a[href="${u.above}"]`);
        await expect(back, `${u.route} leads back to ${u.above}`).toBeVisible();
        const entry = page.locator(
          phone ? `[data-bottom-bar] a[href="${u.above}"]` : `[data-drawer] a[href="${u.above}"]`,
        );
        if (await entry.count()) await expect(entry, 'its entry is lit').toHaveAttribute('aria-current', 'true');
        await back.click();
        // V816: on a phone, Achievements keeps one action beside its title and the others behind the ⋯
        const dots = page.locator('[data-achievements-more]');
        await expect(page.locator(`[data-page-door="${u.page}"]`), `${u.above} is drawn`).toBeAttached();
        const behind = phone && u.above === '/kpis' && (await dots.isVisible());
        if (behind) await dots.click();
        const door = page.locator(behind ? `[data-menu-page-door="${u.page}"]` : `[data-page-door="${u.page}"]`);
        await expect(door, `${u.above} has a button to ${u.route}`).toBeVisible();
        if (phone)
          expect(Math.round((await door.boundingBox())!.height), 'a full touch target').toBeGreaterThanOrEqual(44);
        expect(await sideways(page), `${u.above} does not scroll sideways`).toBe(0);
        await door.click();
        await expect(page).toHaveURL(new RegExp(`${u.route}(\\?|$)`));
      }
      if (role !== 'viewer')
        expect(doors, 'a member has three such pages, a manager and an admin four').toBe(role === 'member' ? 3 : 4);
    });

test('a person set to None on Appraisal has no button to it, and one without Tasks has Projects in the menu', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  const person = await personOf('member');
  await level(person, 'appraisal', 'none');
  await level(person, 'tasks', 'none');
  await signIn(page, person.email, '/kpis');
  await hydrated(page);
  await expect(page.locator('[data-page-door="career"]')).toBeVisible();
  await expect(page.locator('[data-page-door="appraisal"]')).toHaveCount(0);
  await page.locator('[data-drawer] a[href="/projects"]').click();
  await expect(page).toHaveURL(/\/projects/);
  await expect(page.locator('[data-projects]')).toBeVisible();
  await expect(page.locator('[data-crumbs]'), 'nothing above it to go back to').toHaveCount(0);
});

test('a start page that stands under another one still opens', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  const person = await personOf('member');
  await sql(
    `insert into core.person_profile (person_id, start_page) values ($1, 'projects')
     on conflict (person_id) do update set start_page = 'projects'`,
    [person.id],
  );
  await signIn(page, person.email, '/my-day');
  await hydrated(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/projects/);
});
