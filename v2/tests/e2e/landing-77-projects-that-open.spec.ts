/**
 * Landing 77 — Projects that open (boards 34, 35, 37 and 38; V706 to V709). On a PC the list reads, filters, sorts and
 * keeps its address; a project is added from its form, opens on its own page, and its tasks, people, card, updates and
 * files are worked there; a member sees the projects they are on and no Edit columns; on a phone everything is reached
 * by touch and nothing scrolls sideways. The list's columns, statuses and sections by clicks are in
 * landing-77-edit-projects.alone.spec.ts: they are the whole department's. Every value is made up (rule 7).
 * Sabotage: tests/sabotage/landing-77-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { PHONE, sideways } from './support/landing-34';
import { api, boardFor, cardsOn, hydrated, partner, teamFor } from './support/pipeline';
import { day, project, tasksIn } from './support/projects';
import { makePerson, signIn } from './support/stack';

const row = (page: Page, number: string) => page.locator(`[data-project-row="${number}"]`);
const part = (page: Page, name: string) => page.locator(`[data-part="${name}"]`);
const sheet = (page: Page) => page.locator('[data-side-sheet="project"]');
const shots = process.env.V2_SHOTS;
const shot = (page: Page, name: string) =>
  shots ? page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) : Promise.resolve();

/** An admin signed in, with a partner and three projects: one half done, one late, one finished. */
async function world(page: Page) {
  const admin = await makePerson({ admin: true });
  await teamFor(admin);
  const tag = admin.id.slice(0, 8);
  await signIn(page, admin.email, '/my-day');
  await hydrated(page);
  const ctx = page.context();
  const org = `Made-up Partner ${tag}`;
  const orgId = await partner(ctx, org);
  const team = await project(ctx, {
    name: `Team trip ${tag}`,
    work_type: 'client',
    partner_id: orgId,
    start_on: await day(-30),
    due_on: await day(60),
  });
  await tasksIn(ctx, team, 'client', [
    { title: 'Collect names', done: true },
    { title: 'Agree the budget', done: true },
    { title: 'Hold hotel rooms', due: 5 },
    { title: 'Book the bus', due: 9 },
  ]);
  const guide = await project(ctx, { name: `Services guide ${tag}`, due_on: await day(-2) });
  const old = await project(ctx, { name: `Old rates ${tag}`, status: 'done' });
  return { admin, tag, org, orgId, team, guide, old };
}

test('the list on a PC: progress, views, filters and order, kept in the address; a row opens the project', async ({
  page,
}) => {
  const w = await world(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/projects?owner=${w.admin.id}`);
  await hydrated(page);
  await expect(page.locator('[data-project-row]')).toHaveCount(3);
  await expect(row(page, w.team.number)).toContainText(w.org);
  await expect(row(page, w.team.number).locator('[data-progress]')).toHaveText('50%2 of 4');
  await expect(row(page, w.guide.number), 'late is said in words too').toContainText('Overdue');
  await shot(page, 'l77-list-pc');

  await page.locator('[data-view="open"]').click();
  await expect(page.locator('[data-project-row]')).toHaveCount(2);
  await expect(page).toHaveURL(/view=open/);
  await page.locator('[data-filter="type"]').click();
  await page.getByRole('menuitemradio', { name: 'Internal' }).click();
  await expect(page.locator('[data-project-row]')).toHaveCount(1);
  await page.reload();
  await hydrated(page);
  await expect(page.locator('[data-project-row]'), 'a reload opens the same list').toHaveCount(1);
  await page.locator('[data-clear-filters]').click();

  await page.goto(`/projects?owner=${w.admin.id}`);
  await hydrated(page);
  const names = page.locator('[data-project-row] td:nth-child(2)');
  await page.locator('[data-sort="name"]').click();
  await expect(names).toHaveText([`Old rates ${w.tag}`, `Services guide ${w.tag}`, `Team trip ${w.tag}`]);
  await page.locator('[data-sort="name"]').click();
  await expect(names).toHaveText([`Team trip ${w.tag}`, `Services guide ${w.tag}`, `Old rates ${w.tag}`]);

  await row(page, w.team.number).locator('[data-progress]').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${w.team.number}$`));
  await expect(page.locator('h1')).toHaveText(`Team trip ${w.tag}`);
});

test('a project on a PC: added from its form, its tasks ticked and added, a person, an update and its card', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const w = await world(page);
  const mate = await makePerson();
  const ctx = page.context();
  const board = await boardFor(ctx, w.tag);
  await cardsOn(ctx, board, [{ title: 'Yearly deal', partner: w.orgId }]);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/projects');
  await hydrated(page);

  // ------------------------------------------------------------------ a new one, with a partner and the card it comes from
  await page.locator('[data-new-project]').click();
  await sheet(page).locator('[data-project-save]').click();
  await expect(sheet(page).getByText('Needed'), 'a name is asked for').toBeVisible();
  await sheet(page).getByLabel('Project', { exact: true }).fill(`Launch ${w.tag}`);
  await sheet(page).getByLabel('Partner', { exact: true }).fill(w.org);
  await page.getByRole('option', { name: new RegExp(w.org) }).click();
  await sheet(page).getByLabel('Pipeline card').click();
  await page.getByRole('option', { name: /Yearly deal/ }).click();
  await sheet(page).getByLabel('Value').fill('120,000');
  await sheet(page).locator('[data-project-save]').click();
  await expect(page).toHaveURL(/\/projects\/PRJ-/);
  await expect(page.locator('h1')).toHaveText(`Launch ${w.tag}`);
  await expect(part(page, 'progress')).toContainText('120,000');
  await expect(part(page, 'partner').locator('[data-open-card]')).toContainText('Yearly deal');

  // ------------------------------------------------------------------ the one with tasks: ticked, unticked, added
  await page.goto(`/projects/${w.team.number}`);
  await hydrated(page);
  const percent = page.locator('[data-percent]');
  await expect(percent).toHaveText('50%');
  const hotel = part(page, 'tasks').locator('[data-task]').filter({ hasText: 'Hold hotel rooms' });
  await hotel.getByRole('checkbox').click();
  await expect(hotel.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
  await expect(percent).toHaveText('75%');
  await expect(part(page, 'activity')).toContainText('Hold hotel rooms done');
  await hotel.getByRole('checkbox').click();
  await expect(percent, 'a tick taken back counts back').toHaveText('50%');
  await part(page, 'tasks').locator('[data-add-task]').click();
  await page.locator('[data-new-task]').getByLabel('Task', { exact: true }).fill('Print the badges');
  await page.locator('[data-save-task]').click();
  await expect(part(page, 'tasks')).toContainText('Print the badges');
  await expect(percent).toHaveText('40%');

  // ------------------------------------------------------------------ its people
  await part(page, 'people').locator('[data-add-person]').click();
  await page.getByRole('menuitem', { name: mate.name }).click();
  await expect(part(page, 'people')).toContainText(mate.name);
  await expect(part(page, 'people')).toContainText('Member');

  // ------------------------------------------------------------------ how it is going
  await part(page, 'updates').locator('[data-add-update]').click();
  await page.locator('[data-health="at_risk"]').click();
  await page.getByLabel('What to know').fill('The hotel has not answered');
  await page.locator('[data-save-update]').click();
  await expect(part(page, 'updates')).toContainText('The hotel has not answered');
  await expect(part(page, 'updates')).toContainText('At risk');
  await shot(page, 'l77-project-pc');

  // ------------------------------------------------------------------ changed and removed
  await page.locator('[data-edit-project]').click();
  await sheet(page).locator('[data-status="on_hold"]').click();
  await sheet(page).locator('[data-project-save]').click();
  await expect(part(page, 'progress')).toContainText('On hold');
  await page.goto(`/projects/${w.guide.number}`);
  await hydrated(page);
  await page.locator('[data-edit-project]').click();
  await page.locator('[data-remove-project]').click();
  await page.getByRole('dialog').getByLabel('Reason').fill('Made by mistake');
  await page.getByRole('dialog').getByRole('button', { name: 'Remove project' }).last().click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(row(page, w.guide.number)).toHaveCount(0);
});

test('a member sees the projects they are on, reads one they are only on, and has no Edit columns', async ({
  page,
  browser,
}) => {
  const w = await world(page);
  const member = await makePerson();
  await api(page.context(), 'project_member_set', { p_project: w.team.id, p_person: member.id, p_on: true });
  const theirs = await (await browser.newContext()).newPage();
  await theirs.setViewportSize({ width: 1440, height: 1000 });
  await signIn(theirs, member.email, '/projects');
  await hydrated(theirs);
  await expect(row(theirs, w.team.number)).toBeVisible();
  await expect(theirs.locator('[data-project-row]'), 'and no other').toHaveCount(1);
  await expect(theirs.locator('[data-edit-projects]')).toHaveCount(0);
  await theirs.goto(`/projects/${w.team.number}`);
  await hydrated(theirs);
  await expect(theirs.locator('h1')).toHaveText(`Team trip ${w.tag}`);
  await expect(theirs.locator('[data-edit-project]'), 'being on it is not editing it').toHaveCount(0);
  await expect(theirs.locator('[data-arrange]')).toHaveCount(0);
  await theirs.goto(`/projects/${w.guide.number}`);
  await expect(theirs.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await theirs.context().close();
});

test('on a phone: the list and a project, 44 px targets, nothing sideways', async ({ page }) => {
  const w = await world(page);
  await page.setViewportSize(PHONE);
  await page.goto(`/projects?owner=${w.admin.id}`);
  await hydrated(page);
  const card = page.locator(`[data-project-card="${w.team.number}"]`);
  await expect(card).toContainText('50%');
  await expect(card).toContainText('2 of 4');
  await expect(page.locator('[data-project-table]')).toBeHidden();
  await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, 'l77-list-phone');
  await card.click();
  await expect(page.locator('h1')).toHaveText(`Team trip ${w.tag}`);
  const tick = part(page, 'tasks').getByRole('checkbox').last();
  const box = (await tick.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
  const tops = async (name: string) => (await part(page, name).boundingBox())!.y;
  expect(await tops('tasks'), 'one column, in the arranged order').toBeLessThan(await tops('partner'));
  expect(await tops('partner')).toBeLessThan(await tops('people'));
  expect(await tops('people')).toBeLessThan(await tops('activity'));
  await shot(page, 'l77-project-phone');
  await page.locator('[data-edit-project]').click();
  await expect(sheet(page)).toBeVisible();
  await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, 'l77-form-phone');
});
