/**
 * The shell: drawer 232/56 with the pin remembered, Ctrl K, the Create menu, the bottom bar under
 * 640 px (V85), no page title in the top bar, every nav entry a link.
 */
import { expect, test } from '@playwright/test';
import { THEMES, fitToPage, open, setPrefs, shot } from './helpers';
import { makePerson, signIn } from './support/stack';

test('the drawer is 232 px pinned, 56 px collapsed, and the choice survives a reload', async ({ page, context }) => {
  await setPrefs(context, { theme: 'direct' });
  await page.setViewportSize({ width: 1500, height: 900 });
  await open(page, '/my-day');
  const drawer = page.locator('[data-drawer]');
  expect((await drawer.boundingBox())!.width).toBeCloseTo(232, 0);
  // the foot control says what it does in words while the drawer is open (no unlabelled icons)
  await expect(page.locator('[data-drawer-pin]'), 'the pin control has a visible label').toHaveText('Unpin drawer');
  await page.locator('[data-drawer-pin]').click();
  await expect(drawer).toHaveAttribute('data-expanded', 'false');
  expect((await drawer.boundingBox())!.width).toBeCloseTo(56, 0);
  await page.reload();
  await expect(page.locator('[data-drawer]')).toHaveAttribute('data-expanded', 'false');
  // collapsed: the rail opens as an overlay on hover and closes on Escape
  await page.locator('[data-drawer]').hover();
  await expect(page.locator('[data-drawer]')).toHaveAttribute('data-expanded', 'true');
  await page.mouse.move(800, 400);
  await expect(page.locator('[data-drawer]')).toHaveAttribute('data-expanded', 'false');
});

test('Ctrl K opens the palette and goes to a page', async ({ page, context }) => {
  await setPrefs(context, { theme: 'light' });
  await page.setViewportSize({ width: 1500, height: 900 });
  await open(page, '/my-day');
  await page.keyboard.press('Control+k');
  const palette = page.locator('[data-command-palette]');
  await expect(palette).toBeVisible();
  await palette.getByPlaceholder('Go to a page or search…').fill('Tas');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(palette).toBeHidden();
  await expect(page.locator('[data-drawer] a[aria-current="page"]')).toHaveText('Tasks');
});

test('the Create menu offers only built screens (W4/W28, V217); the top bar carries no page title', async ({
  page,
  context,
}) => {
  await setPrefs(context, { theme: 'direct' });
  await page.setViewportSize({ width: 1500, height: 900 });
  await open(page, '/partners?view=clients');
  // Capture, Tasks, Partners, Suppliers, Finance (Invoice, QA-556) and the KPIs page (Achievement) are built; a page not
  // yet built would be absent, never greyed
  await page.locator('[data-create]').click();
  await expect(page.getByRole('menuitem')).toHaveText([
    'Capture',
    'Task',
    'Log activity',
    'Partner',
    'Supplier',
    'Invoice',
    'Achievement',
    'Idea',
  ]);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-topbar]')).not.toContainText('Partners');
  await expect(page.locator('h1')).toHaveText('Partners');
  await expect(page.locator('[data-drawer] a[aria-current="page"]')).toHaveText('Partners');
});

test('under 640 px the bottom bar carries the first four of the menu and More, and More opens the rest', async ({
  page,
  context,
}) => {
  await setPrefs(context, { theme: 'direct' });
  await page.setViewportSize({ width: 400, height: 800 });
  await open(page, '/my-day');
  await expect(page.locator('[data-drawer]')).toBeHidden();
  const bar = page.locator('[data-bottom-bar]');
  await expect(bar).toBeVisible();
  await expect(bar.locator('a, button')).toHaveText(['My day', 'Tasks', 'Partners', 'Finance', 'More', 'Create']);
  await expect(bar.locator('a[aria-current="page"]')).toHaveText('My day');
  await page.locator('[data-bottom-more]').click();
  const sheet = page.locator('[data-more-sheet]');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Achievements' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-bottom-more]')).toBeFocused();
  // Create is the bar's last slot on a phone (V217)
  await expect(page.locator('[data-create-bar]')).toBeVisible();
  await expect(page.locator('[data-create]')).toBeHidden();
});

test('a tablet keeps the drawer and has no bottom bar (V85)', async ({ page, context }) => {
  await setPrefs(context, { theme: 'direct' });
  await page.setViewportSize({ width: 800, height: 900 });
  await open(page, '/my-day');
  await expect(page.locator('[data-drawer]')).toBeVisible();
  await expect(page.locator('[data-bottom-bar]')).toBeHidden();
  await expect(page.locator('[data-create-bar]')).toBeHidden();
});

test('every drawer entry is a link and the active one is marked', async ({ page, context }) => {
  await setPrefs(context, { theme: 'dark' });
  await page.setViewportSize({ width: 1500, height: 900 });
  await open(page, '/kpis');
  const links = page.locator('[data-drawer] a[href]');
  // logo, the admin's 11 built entries (Suppliers is a tab of Partners — V217; unbuilt pages hide — QA3-002; Appraisal
  // is built since Landing 62c — V668, Pipeline since 76 — V700 — and Projects since 77), Settings; My profile is in the avatar menu only (daily use 10)
  await expect(links).toHaveCount(13);
  await expect(page.locator('[data-drawer] a[aria-current="page"]')).toHaveAttribute('href', '/kpis');
});

test('the drawer comes from the registry: a team member sees no Settings and no page at level none', async ({
  page,
  context,
}) => {
  // The menu rule (V238): a member's menu is every page their access opens — Pipeline is none for a member (brief E) —
  // and Settings is the admin's door. Finance follows the access: a member starts at Full on it (the owner, 21 Nov:
  // "everyone sees Finance"; this overrules Landing 34's none), so it IS in a member menu. The drawer's head (the logo
  // and the word "Corporate", a link to My day) is not an entry of the menu.
  await setPrefs(context, { theme: 'direct' });
  await page.setViewportSize({ width: 1500, height: 900 });
  const member = await makePerson();
  await signIn(page, member.email, '/my-day');
  await page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
  const labels = await page
    .locator('[data-drawer] a[href]:not([data-entity]):not([data-drawer-head] a)')
    .allInnerTexts();
  expect(labels.map((l) => l.trim()).filter(Boolean)).toEqual([
    'My day',
    'Tasks',
    'Partners',
    'Projects',
    'Finance',
    'Achievements',
    'Reports',
    'Discount codes',
    'Appraisal',
  ]);
  await expect(page.locator('[data-drawer]').getByRole('link', { name: 'Pipeline' }), 'none for a member').toHaveCount(
    0,
  );
  await expect(
    page.locator('[data-drawer]').getByRole('link', { name: 'Finance' }),
    'Finance is in a member menu (the owner, 21 Nov: members start at Full)',
  ).toHaveCount(1);
  await expect(page.locator('[data-drawer-head] a'), 'the head reads Corporate beside the logo').toHaveText(
    'Corporate',
  );
  await expect(page.locator('[data-drawer]').getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await page.locator('[data-profile-chip]').click();
  await expect(page.getByRole('menuitem', { name: 'My profile' })).toBeVisible();
});

for (const theme of THEMES) {
  for (const width of [1500, 400] as const) {
    test(`shot · my-day · ${theme} · ${width}px`, async ({ page, context }) => {
      await setPrefs(context, { theme });
      await page.setViewportSize({ width, height: 900 });
      await open(page, '/my-day');
      await expect(page.locator('h1')).toBeVisible();
      await fitToPage(page, width);
      await page.screenshot({ path: shot(`my-day-${theme}-${width}`) });
    });
  }
}
