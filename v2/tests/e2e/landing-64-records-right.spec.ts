/**
 * Landing 64 — records that show or keep the wrong thing (the review of 2 Dec: B14, B15, B16, F-03, F-16), in the
 * browser. A TEST member removes a task that has steps and an open question; the question leaves My day's waiting
 * lists; Restore in Recently deleted brings the task back WITH its steps, and the row leaves the list. A note with no
 * title, once removed, reads as not there — one press opens Recently deleted, where it is listed by its own words and
 * restored. A partner's name typed in the achievement form and not picked says so under the box.
 * Every value is made up (rule 7).
 * Sabotage: tests/sabotage/landing-64-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));

/** Two made-up TEST members on one made-up team: a task has a team, and only a TEST user's task shows Remove. */
async function twoOnATeam() {
  const [member, peer] = await Promise.all([makePerson(), makePerson()]);
  const tag = member.id.slice(0, 8);
  const [team] = await sql<{ id: string }>(
    `insert into core.team (department_id, code, name_en, name_ar)
       select department_id, $2, $3, $4 from core.person where id = $1 returning id`,
    [member.id, `l64_${tag}`, `Test Team ${tag}`, `فريق اختبار ${tag}`],
  );
  await sql(`update core.person set team_id = $3, is_test = true where id in ($1, $2)`, [member.id, peer.id, team!.id]);
  return { member, peer, tag };
}

test('a removed task comes back with its steps, and its question waits on nobody meanwhile', async ({ page }) => {
  const { member, peer, tag } = await twoOnATeam();
  await signIn(page, member.email, '/my-day');
  await hydrated(page);
  const ctx = page.context();

  const made = await callAs(ctx, 'task_create', { p_values: { title: `Made-up task with steps ${tag}` } });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  const task = made.body as { id: string; number: string };
  for (const text of ['Made-up step one', 'Made-up step two']) {
    const step = await callAs(ctx, 'action_item_add', { p_task: task.id, p_values: { text } });
    expect(step.status, JSON.stringify(step.body)).toBe(200);
  }
  await callAs(ctx, 'task_helpers_set', { p_id: task.id, p_people: [peer.id] });
  const asked = await callAs(ctx, 'comment_add', {
    p_entity: 'task',
    p_id: task.id,
    p_body: `Made-up question ${tag}?`,
    p_asked_to: peer.id,
  });
  expect(asked.status, JSON.stringify(asked.body)).toBe(200);

  await page.goto('/my-day');
  await hydrated(page);
  await expect(page.locator('[data-waiting-on-others]'), 'the open question waits on the colleague').toContainText(
    `Made-up question ${tag}?`,
  );

  const removed = await callAs(ctx, 'test_tasks_remove', { p_ids: [task.id], p_reason: 'made up: removed' });
  expect(removed.status, JSON.stringify(removed.body)).toBe(200);
  await page.goto('/my-day');
  await hydrated(page);
  await expect(
    page.locator('[data-waiting-on-others]'),
    'a question on a removed task is not waiting on others',
  ).not.toContainText(`Made-up question ${tag}?`);

  await page.goto('/recently-deleted');
  await hydrated(page);
  const row = page.locator(`[data-deleted-row="${task.id}"]`);
  await expect(row).toContainText(`Made-up task with steps ${tag}`);
  await row.locator('[data-deleted-restore]').click();
  await expect(row, 'the restored task leaves Recently deleted').toHaveCount(0);

  const back = await callAs(ctx, 'task', { p_id: task.id });
  expect(back.status, JSON.stringify(back.body)).toBe(200);
  const now = back.body as { action_items: unknown[]; helpers: string[] };
  expect(now.action_items.length, 'the restored task has its action items back').toBe(2);
  expect(now.helpers, 'and its helper').toEqual([peer.id]);
  await page.goto(`/tasks/${task.number}?tab=items`);
  await hydrated(page);
  await expect(page.getByText('Made-up step one')).toBeVisible();
  await expect(page.getByText('Made-up step two')).toBeVisible();
});

test('a removed note with no title is found in Recently deleted by its words, one press from the note', async ({
  page,
}) => {
  const { member, tag } = await twoOnATeam();
  await signIn(page, member.email, '/my-day');
  await hydrated(page);
  const ctx = page.context();
  const note = await callAs(ctx, 'note_capture', {
    p_kind: 'sticky',
    p_values: { body: `Made-up words ${tag} on the first line\nand more below` },
  });
  expect(note.status, JSON.stringify(note.body)).toBe(200);
  const id = (note.body as { id: string }).id;
  const gone = await callAs(ctx, 'my_notes_remove', { p_ids: [id], p_reason: 'made up: cleared' });
  expect(gone.status, JSON.stringify(gone.body)).toBe(200);

  await page.goto(`/my-day/notes/${id}`);
  await hydrated(page);
  const way = page.locator('[data-note-recently-deleted]');
  await expect(way, 'a note that is not there offers Recently deleted').toBeVisible();
  await way.click();
  await expect(page).toHaveURL(/\/recently-deleted$/);
  const row = page.locator(`[data-deleted-row="${id}"]`);
  await expect(row, 'the removed note is listed by the first line of its words').toContainText(
    `Made-up words ${tag} on the first line`,
  );
  await row.locator('[data-deleted-restore]').click();
  await expect(row).toHaveCount(0);
  const back = await callAs(ctx, 'my_note', { p_id: id });
  expect(back.status, 'the restored note opens again').toBe(200);
});

test('a note removed on its own page reads as not there at once, and Undo opens it again', async ({ page }) => {
  const { member, tag } = await twoOnATeam();
  await signIn(page, member.email, '/my-day');
  await hydrated(page);
  const title = `Made-up note ${tag}`;
  const note = await callAs(page.context(), 'note_capture', { p_kind: 'sticky', p_values: { title } });
  expect(note.status, JSON.stringify(note.body)).toBe(200);

  await page.goto(`/my-day/notes/${(note.body as { id: string }).id}`);
  await hydrated(page);
  await page.locator('[data-note-menu]').click();
  await page.locator('[data-note-remove]').click();
  const ask = page.getByRole('dialog');
  await ask.getByRole('textbox').fill('made up: cleared');
  await ask.getByRole('button', { name: 'Remove', exact: true }).click();

  const way = page.locator('[data-note-recently-deleted]');
  await expect(way, 'the page of a note just removed says it is not there').toBeVisible();
  await expect(page.locator('[data-note-menu]')).toHaveCount(0);

  await page.locator('[data-sonner-toast]').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('[data-note-menu]'), 'Undo opens the note again where it was').toBeVisible();
  await expect(way).toHaveCount(0);
});

test('a partner typed in the achievement form and not picked says so under the box', async ({ page }) => {
  const { member, tag } = await twoOnATeam();
  await signIn(page, member.email, '/kpis/achievements/new');
  await hydrated(page);
  const box = page.locator('[data-log-form] [data-partner-search]');
  await box.fill(`Made-up partner nobody picked ${tag}`);
  await box.blur();
  await expect(
    page.locator('[data-log-form] [data-partner-unpicked]'),
    'a typed partner that was not picked says so',
  ).toHaveText('Not chosen yet. Pick the partner from the list, or clear the box.');
  await expect(page.locator('[data-log-form] button[type="submit"]')).toBeDisabled();
  await box.fill('');
  await expect(page.locator('[data-log-form] [data-partner-unpicked]')).toHaveCount(0);
});
