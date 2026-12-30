/**
 * Landing 78 — the Overview (boards 40 to 45) on the real app and the local stack: a manager opens on the Team view
 * and a member has only their own; each block's figures are the ones seeded; a person arranges their own blocks; an
 * admin arranges a role's, which a person's own arrangement then beats; and all of it on a 375 px phone. The Arabic
 * views are in landing-78-overview-arabic.alone.spec.ts. Every value is made up.
 * Sabotage: tests/sabotage/landing-78-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { hydrated, personAs, signedInAs, tag } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { seedPace } from './support/landing-54';
import { api, boardFor } from './support/pipeline';
import { roleLikeManager, seedTeam, shot } from './support/landing-78';
import { signIn, sql } from './support/stack';
import { small } from './support/taps';

const block = (page: Page, kind: string) => page.locator(`[data-overview-block="${kind}"]`);
const kinds = (page: Page) =>
  page.locator('[data-overview-block]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.overviewBlock));
const row = (page: Page, kind: string) => page.locator(`[data-arrange-block="${kind}"]`);
const TEAM = ['today', 'waits', 'kpi_pace', 'board:tender', 'team_load', 'reports'];
const ME = ['today', 'my_kpis', 'waits', 'my_pipeline', 'projects'];

test('a manager opens on the Team view, whose figures are the team’s, and can turn to their own', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const word = tag();
  const { manager, member } = await seedTeam(word);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, manager.email, '/overview');
  await hydrated(page);
  expect(await kinds(page), 'the starting blocks of the Team view').toEqual(TEAM);
  const now = block(page, 'today');
  await expect(now.locator('[data-overview-tile="due_today"]')).toHaveText('2');
  await expect(now.locator('[data-overview-tile="overdue"]')).toHaveText('1');
  await expect(now.locator('[data-overview-tile="done_today"]')).toHaveText('1');
  // what is due today first, then what is overdue, each with its owner
  const rows = now.locator('[data-overview-tasks] li');
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('Today');
  await expect(rows.last()).toContainText(`Made-up overdue ${word}`);
  await expect(rows.last()).toContainText(member.name);
  await expect(rows.last()).toContainText('Overdue');
  await expect(block(page, 'team_load').locator('[data-overview-load]')).toHaveCount(2);
  await expect(page.locator('[data-banner-line]')).toContainText(/^Department year 20\d\d · Q[1-4] · Appraisal year/);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, 'team-1440');

  await page.locator('[data-pill="me"]').click();
  await expect(page.locator('[data-overview-blocks="me"]')).toBeVisible();
  expect(await kinds(page), 'the starting blocks of the Me view').toEqual(ME);
  await expect(block(page, 'today').locator('[data-overview-tile="due_today"]')).toHaveText('1');
  await shot(page, 'me-1440');

  // a member has their own Overview and nothing of the team's, even by address
  const m = await signedInAs(browser, member, '/overview?view=team');
  await expect(m.page.locator('[data-overview-blocks="me"]')).toBeVisible();
  await expect(m.page.locator('[data-pill="team"]')).toHaveCount(0);
  await expect(block(m.page, 'today').locator('[data-overview-tile="overdue"]')).toHaveText('1');
  await block(m.page, 'today')
    .getByRole('link', { name: `Made-up overdue ${word}` })
    .click();
  await expect(m.page).toHaveURL(/\/tasks\/[^/?]+$/);
  await expect(m.page.locator('#main')).toContainText(`Made-up overdue ${word}`);
  await m.context.close();
});

test('the KPI block holds the department quarter against its months, for any quarter picked', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const seed = await seedPace(page, browser);
  try {
    const quarter = Math.ceil(Number(seed.last.slice(5, 7)) / 3);
    const year = seed.last.slice(0, 4);
    const m = await signedInAs(browser, seed.manager, '/overview');
    await hydrated(m.page);
    const kpis = block(m.page, 'kpi_pace');
    await kpis.locator(`[data-pill="${year}"]`).click();
    await expect(kpis.locator(`[data-pill="${year}"]`)).toHaveAttribute('aria-current', 'true');
    await kpis.locator(`[data-pill="q${quarter}"]`).click();
    await expect(kpis.locator(`[data-pill="q${quarter}"]`)).toHaveAttribute('aria-current', 'true');
    // the fixes KPI: 4 last month, and 6 more this month where both months are in one quarter; 4 are logged
    const same = seed.now.slice(0, 4) === year && Math.ceil(Number(seed.now.slice(5, 7)) / 3) === quarter;
    const line = kpis.locator('[data-overview-kpi]').first();
    await expect(kpis.locator('[data-overview-kpi]')).toHaveCount(3);
    await expect(line).toContainText(`Q${quarter} target ${same ? 10 : 4}`);
    await shot(m.page, 'kpis-1440');
    // the member sees the plan's two KPIs as their own, in the appraisal year
    const own = await signedInAs(browser, seed.member, '/overview');
    await expect(block(own.page, 'my_kpis').locator('[data-overview-my-kpi]')).toHaveCount(2);
    await expect(block(own.page, 'my_kpis').locator('[data-pill^="a20"][aria-current="true"]')).toHaveText(
      /^20\d\d-\d\d$/,
    );
    await shot(own.page, 'member-1440');
    await own.context.close();
    await m.context.close();
  } finally {
    await seed.close();
  }
});

test('a person arranges their own blocks: order, name, rows, hidden, and back to the start', async ({ page }) => {
  test.setTimeout(240_000);
  const { manager } = await seedTeam(tag());
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, manager.email, '/overview');
  await hydrated(page);
  // hidden from its own menu
  await block(page, 'board:tender').getByRole('button', { name: 'Tenders: more' }).click();
  await page.getByRole('menuitem', { name: 'Hide' }).click();
  await expect(block(page, 'board:tender')).toHaveCount(0);

  await page.locator('[data-overview-arrange]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Arrange blocks' })).toBeVisible();
  await expect(page.getByLabel('Applies to'), 'only an admin arranges for others').toHaveCount(0);
  await expect(page.locator('[data-arrange-list="hidden"] [data-arrange-block="board:tender"]')).toBeVisible();
  await shot(page, 'arrange-1440');
  await page.getByRole('button', { name: 'Move Team load up' }).click();
  await page.getByRole('switch', { name: 'Show Partnerships' }).click();
  await page.getByRole('button', { name: 'Edit Today' }).click();
  await page.getByLabel('Name in English').fill('Made-up day');
  await page.getByLabel('Rows').fill('1');
  await page.getByRole('button', { name: 'Apply' }).click();
  // nothing is written before Save: leaving asks first
  await page.locator('section').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'Leave without saving?' })).toBeVisible();
  await page.getByRole('button', { name: 'Stay' }).click();
  await page.locator('section').getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/overview\?view=team$/);
  const mine = ['today', 'waits', 'team_load', 'kpi_pace', 'reports', 'board:partnership'];
  await expect.poll(() => kinds(page)).toEqual(mine);
  await expect(block(page, 'today').getByRole('heading', { name: 'Made-up day' })).toBeVisible();
  await expect(block(page, 'today').locator('[data-overview-tasks] li')).toHaveCount(1);
  await page.reload();
  expect(await kinds(page), 'and it stays').toEqual(mine);

  // dragged by its handle: the last block to the first place
  await page.locator('[data-overview-arrange]').click();
  await hydrated(page);
  const from = (await row(page, 'board:partnership').locator('[data-arrange-handle]').boundingBox())!;
  const to = (await row(page, 'today').boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 60, to.y + 20, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('[data-arrange-list="shown"] [data-arrange-block]').first()).toHaveAttribute(
    'data-arrange-block',
    'board:partnership',
  );
  await page.locator('section').getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByRole('button', { name: 'Reset' })).toBeDisabled();
  await page.goto('/overview');
  expect(await kinds(page), 'the starting blocks again').toEqual(TEAM);
});

test('a Pipeline board removed while the arrangement is open takes only its own block with it (V555)', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const admin = await signedInAs(browser, await personAs('admin'), '/overview');
  const board = await boardFor(admin.context, tag());
  const manager = await personAs('manager');
  await signIn(page, manager.email, '/overview/arrange?view=team');
  await hydrated(page);
  await expect(row(page, `board:${board}`)).toBeVisible();
  await api(admin.context, 'pipeline_board_remove', { p_board: board });
  await admin.context.close();
  await page.getByRole('button', { name: 'Move Team load up' }).click();
  await page.locator('section').getByRole('button', { name: 'Save' }).click();
  await expect(page, 'the save goes through').toHaveURL(/\/overview\?view=team$/);
  await expect.poll(() => kinds(page)).toEqual(['today', 'waits', 'kpi_pace', 'team_load', 'board:tender', 'reports']);
  await page.goto('/overview/arrange?view=team');
  await expect(row(page, 'board:tender')).toBeVisible();
  await expect(row(page, `board:${board}`)).toHaveCount(0);
});

test('an admin arranges a role’s Overview; a person’s own arrangement stands before it', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const key = `l78_${tag()}`;
  const role = await roleLikeManager(key);
  const [one, two] = await Promise.all([personAs('manager'), personAs('manager')]);
  await sql(`update core.person set role_id = $1 where id = any($2::uuid[])`, [role, [one.id, two.id]]);
  const own = await signedInAs(browser, two, '/overview');
  await hydrated(own.page);
  await block(own.page, 'waits').getByRole('button', { name: 'Waits on me: more' }).click();
  await own.page.getByRole('menuitem', { name: 'Hide' }).click();
  await expect(block(own.page, 'waits')).toHaveCount(0);

  const admin = await personAs('admin');
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, admin.email, '/overview/arrange');
  await hydrated(page);
  await page.getByLabel('Applies to').click();
  await page.getByRole('option', { name: `Test Role ${key}` }).click();
  await expect(page).toHaveURL(new RegExp(role));
  await page.getByRole('switch', { name: 'Show Team load' }).click();
  await page.locator('section').getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/overview\?view=team$/);

  const a = await signedInAs(browser, one, '/overview');
  expect(await kinds(a.page), 'the role’s arrangement').toEqual(TEAM.filter((k) => k !== 'team_load'));
  await own.page.reload();
  expect(await kinds(own.page), 'their own, not the role’s').toEqual(TEAM.filter((k) => k !== 'waits'));
  await a.context.close();
  await own.context.close();
});

test('on a phone: one column, nothing sideways, every target 44 px, and Save stays in reach', async ({ page }) => {
  test.setTimeout(240_000);
  const { manager } = await seedTeam(tag());
  await page.setViewportSize(PHONE);
  await signIn(page, manager.email, '/overview');
  await hydrated(page);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  const boxes = await Promise.all(TEAM.map((k) => block(page, k).boundingBox()));
  expect(new Set(boxes.map((b) => b!.x)).size, 'one column').toBe(1);
  expect(await small(page)).toEqual([]);
  await shot(page, 'team-375');
  await page.goto('/overview?view=me');
  await hydrated(page);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, 'me-375');

  await page.goto('/overview/arrange?view=team');
  await hydrated(page);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await small(page)).toEqual([]);
  await shot(page, 'arrange-375');
  await page.getByRole('switch', { name: 'Show Tenders' }).click();
  const save = page.getByRole('button', { name: 'Save' });
  await expect(save).toBeInViewport();
  await save.click();
  await expect(page).toHaveURL(/\/overview\?view=team$/);
  await expect(block(page, 'board:tender')).toHaveCount(0);
});
