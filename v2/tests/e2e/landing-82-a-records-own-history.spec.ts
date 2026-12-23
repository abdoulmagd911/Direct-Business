/**
 * Landing 82 (V733) in the browser: a record's own History carries what Activity got in Landing 69. On an organisation
 * and on a task: a line opens the record it lives on, a changed reference is named and never a dash, and the technical
 * kinds of record read in plain words, on the History and in Activity's What filter. Wide and at 375 px. Every value is
 * made up. Sabotage: tests/sabotage/landing-82-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { doorOf, hydrated, signedInAs, tag } from './support/landing-32';
import { DESKTOP, PHONE, sideways, staffAs } from './support/landing-34';
import { sql } from './support/stack';

test('a record’s own History opens its lines, names what changed and reads in plain words', async ({ browser }) => {
  test.setTimeout(240_000);
  const t = tag();
  const head = await staffAs('head');
  const mate = await staffAs('member');
  await sql(`update core.person set team_id = $2 where id = $1`, [mate.id, head.teamId]);
  const me = await signedInAs(browser, head, '/my-day');
  const page = me.page;
  await hydrated(page);
  const call = doorOf(me.context);
  const org = async (word: string) =>
    (
      await call('partner_create', {
        p_partner: { trade_name_en: word, sides: [{ side: 'client', type: 'corporate' }] },
      })
    ).id!;
  const first = await org(`Made Up First ${t}`);
  await call('note_add', { p_entity: 'partner', p_id: first, p_kind: 'comment', p_body: `Made-up note ${t}` });
  const task = await call<{ id: string }>('task_create', {
    p_values: { title: `Made-up task ${t}`, partner_id: first, type: 'follow_up' },
  });
  await call('task_helpers_set', { p_id: task.id, p_people: [mate.id] });
  const { version } = await call<{ version: number }>('task', { p_id: task.id });
  await call('task_update', { p_id: task.id, p_values: { type: 'meeting' }, p_version: version });

  const rows = page.locator('[data-history-row]');
  for (const size of [DESKTOP, PHONE]) {
    await page.setViewportSize(size);
    // ---------------------------------------------------------------- the organisation
    await page.goto(`/partners/${first}?tab=history`);
    await hydrated(page);
    await expect(
      rows.filter({ hasText: 'Note added' }).locator('a').first(),
      'a note’s line opens its organisation',
    ).toHaveAttribute('href', `/partners/${first}`);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    // ---------------------------------------------------------------- the task
    await page.goto(`/tasks/${task.id}?tab=history`);
    await hydrated(page);
    await expect(
      rows.filter({ hasText: 'Helper added' }).locator('a').first(),
      'a helper’s line opens the task',
    ).toHaveAttribute('href', `/tasks/${task.id}`);
    const type = page.locator('[data-history-field="type_id"]').first();
    await expect(type, 'the changed type is named, never a dash').toContainText('Follow-up → Meeting');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  }

  // ------------------------------------------------------------------ the What filter of Activity reads the same words
  await page.setViewportSize(DESKTOP);
  await page.goto('/activity');
  await hydrated(page);
  await page.locator('[data-activity-filters]').getByLabel('What', { exact: true }).click();
  const options = page.getByRole('option');
  await expect(options.filter({ hasText: /^ID or code$/ })).toHaveCount(1);
  const all = await options.allInnerTexts();
  expect(
    all.filter((w) => /identifier|capability|definition|match pin/i.test(w)),
    'no technical word',
  ).toEqual([]);
  await me.context.close();
});
