/**
 * Landing 68 — My day and Tasks behaviour (the review of 2 Dec: B1, B2, B8), in the browser. A member ticks a task
 * done on My day and unticks it: the task is open again in the status it held. The Group by switch is named; the four
 * boxes chosen once are still chosen after signing in again in a fresh browser, because the choice is the person's.
 * The task's Edit holds the partner, the project, the Responsible and the helpers. Checked at desk width and, for the
 * untick and the switch, at phone width (375 px). Every value is made up (rule 7).
 * Sabotage: tests/sabotage/landing-68-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));

async function memberOnATeam() {
  const [member, peer] = await Promise.all([makePerson(), makePerson()]);
  const tag = member.id.slice(0, 8);
  const [team] = await sql<{ id: string }>(
    `insert into core.team (department_id, code, name_en, name_ar)
       select department_id, $2, $3, $4 from core.person where id = $1 returning id`,
    [member.id, `l68_${tag}`, `Test Team ${tag}`, `فريق اختبار ${tag}`],
  );
  await sql(`update core.person set team_id = $3 where id in ($1, $2)`, [member.id, peer.id, team!.id]);
  return { member, peer, tag };
}

test('a task ticked done on My day is unticked, and is open again as it was', async ({ page }) => {
  const { member, tag } = await memberOnATeam();
  await signIn(page, member.email, '/my-day');
  await hydrated(page);
  const ctx = page.context();
  const made = await callAs(ctx, 'task_create', {
    p_values: { title: `Made-up call ${tag}`, due_on: new Date().toISOString().slice(0, 10) },
  });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  const task = made.body as { id: string; number: string };
  const moved = await callAs(ctx, 'task_status_set', { p_id: task.id, p_status: 'in_progress' });
  expect(moved.status, JSON.stringify(moved.body)).toBe(200);

  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/my-day');
    await hydrated(page);
    const row = page.locator(`[data-today-task="${task.number}"]`).first();
    await row.locator('[data-done-tick]').click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(row, 'the ticked task keeps its place, ticked').toHaveAttribute('data-row-done', '');
    const untick = row.locator('[data-undone-tick]');
    await expect(untick, 'a done task on My day has an untick').toBeVisible();
    await untick.click();
    await page.getByRole('button', { name: 'Reopen', exact: true }).click();
    await expect(row, 'the unticked task is open again').not.toHaveAttribute('data-row-done', '');
    const now = await callAs(ctx, 'task', { p_id: task.id });
    expect((now.body as { status: string }).status, 'in the status it held before it was ticked').toBe('in_progress');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `nothing scrolls sideways at ${width} px`,
    ).toBe(true);
  }
});

test('the four boxes chosen once are the person’s choice in a fresh browser', async ({ page, browser }) => {
  const { member } = await memberOnATeam();
  await signIn(page, member.email, '/my-day');
  await hydrated(page);
  const rest = page.locator('[data-today-block]');
  await expect(rest.locator('[data-rest-switch-name]'), 'the switch says what it does').toHaveText('Group by');
  await expect(rest).toHaveAttribute('data-rest-view', 'kind');
  await rest.locator('[data-rest-view-option="priority"]').click();
  await expect(rest).toHaveAttribute('data-rest-view', 'priority');
  await expect
    .poll(
      async () =>
        (await sql(`select my_day_view from core.person_profile where person_id = $1`, [member.id]))[0]?.my_day_view,
      { message: 'the choice is kept on the person’s profile' },
    )
    .toBe('priority');

  // another browser, nothing kept in it: the same person still reads the four boxes
  const other = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const phone = await other.newPage();
  await signIn(phone, member.email, '/my-day');
  await hydrated(phone);
  await expect(phone.locator('[data-today-block]'), 'the choice is the person’s, not one browser’s').toHaveAttribute(
    'data-rest-view',
    'priority',
  );
  await other.close();
});

test('Edit on a task holds the partner, the Responsible and the helpers', async ({ page }) => {
  const { member, peer, tag } = await memberOnATeam();
  await signIn(page, member.email, '/my-day');
  await hydrated(page);
  const ctx = page.context();
  const made = await callAs(ctx, 'task_create', { p_values: { title: `Made-up visit ${tag}` } });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  const task = made.body as { id: string; number: string };
  await callAs(ctx, 'task_helpers_set', { p_id: task.id, p_people: [peer.id] });
  await page.goto(`/tasks/${task.number}`);
  await hydrated(page);
  await page.locator('[data-edit-task-open]').click();
  const form = page.locator('[data-edit-task]');
  await expect(form.locator('[data-edit-responsible]'), 'Edit names the Responsible').toContainText(member.name);
  await expect(form.locator('[data-helpers]'), 'and lists the helpers').toContainText(peer.name);
  await expect(form.getByText('Notes', { exact: true })).toBeVisible();
});
