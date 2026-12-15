/**
 * Landing 61 — an idea turned into a task is shown on the task (the owner's yes, 15 Dec 2026). A member captures an
 * idea (private by default), turns it into a task, opens the task and reads "From idea" with the idea's title in its
 * header; the chip opens the idea and the idea's page leads back to the task. A task made from a plain note says
 * "From note". Every value is made up (rule 7).
 * Sabotage: tests/sabotage/landing-61-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));

test('a task made from an idea says it was an idea, and the chip leads to the idea', async ({ page }) => {
  const member = await makePerson();
  const tag = member.id.slice(0, 8);
  // a task has a team: the member is put on a made-up one
  const [team] = await sql<{ id: string }>(
    `insert into core.team (department_id, code, name_en, name_ar)
       select department_id, $2, $3, $4 from core.person where id = $1 returning id`,
    [member.id, `l61_${tag}`, `Test Team ${tag}`, `فريق اختبار ${tag}`],
  );
  await sql(`update core.person set team_id = $2 where id = $1`, [member.id, team!.id]);
  await signIn(page, member.email, '/my-day');
  await hydrated(page);
  const ctx = page.context();

  const idea = await callAs(ctx, 'note_capture', { p_kind: 'idea', p_values: { title: `Made-up idea ${tag}` } });
  expect(idea.status, JSON.stringify(idea.body)).toBe(200);
  const ideaId = (idea.body as { id: string }).id;
  const made = await callAs(ctx, 'note_turn_into', { p_note: ideaId, p_kind: 'task', p_values: {} });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  const number = (made.body as { number: string }).number;

  await page.goto(`/tasks/${number}`);
  await hydrated(page);
  const chip = page.locator('[data-from-note]');
  await expect(chip, 'the task shows the idea it came from').toContainText('From idea');
  await expect(chip).toContainText(`Made-up idea ${tag}`);
  await chip.click();
  await expect(page).toHaveURL(new RegExp(`/my-day/notes/${ideaId}$`));

  // a plain note turned into a task says "From note"
  const note = await callAs(ctx, 'note_capture', { p_kind: 'sticky', p_values: { title: `Made-up list ${tag}` } });
  const made2 = await callAs(ctx, 'note_turn_into', {
    p_note: (note.body as { id: string }).id,
    p_kind: 'task',
    p_values: {},
  });
  await page.goto(`/tasks/${(made2.body as { number: string }).number}`);
  await hydrated(page);
  await expect(page.locator('[data-from-note]')).toContainText('From note');
  await expect(page.locator('[data-from-note]')).not.toContainText('From idea');
});
