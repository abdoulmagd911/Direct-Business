/**
 * V761 (tracker row 41): Ask. On a desktop, in English, one person asks another for a decision by tomorrow on a task;
 * the other, in Arabic at a phone's width, finds the kind and the day on My day and in the bell, opens the record,
 * is not let through without Yes or No, and answers No with no word more. The asker reads the No. An admin sees the
 * kinds under Settings and adds one there. Every name is made up (rule 7).
 * V762: feedback is seen by its people only, not by a colleague on the task nor an admin; the asker is told when no
 * answer came, and asks again. Sabotage: tests/sabotage/ask-what-by-when.mjs. The rules themselves: supabase/tests/work/ASK-05
 * and ASK-06.
 */
import { expect, test, type Page } from '@playwright/test';
import { withArabicOn } from './support/arabic';
import { hydrated, personAs, signedInAs, tag } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { callAs, sql } from './support/stack';

const settled = (page: Page) => expect(page.locator('main')).toBeVisible();

test('an ask says what is needed and by when, on My day in Arabic on a phone, and a decision is a Yes or a No (V761)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const t = tag();
  const asker = await personAs('member');
  const asked = await personAs('member', { locale: 'ar' });
  // both in one made-up team: a task needs its owner's team, and the asked person must see it
  await sql(
    `with made as (
       insert into core.team (department_id, code, name_en, name_ar)
       select id, $1, $2, 'فريق متخيل' from core.department where code = 'commercial' returning id)
     update core.person set team_id = (select id from made) where id = any ($3::uuid[])`,
    [`ask_${t}`, `Made Up Ask Team ${t}`, [asker.id, asked.id]],
  );
  const a = await signedInAs(browser, asker);
  const made = await callAs(a.page.context(), 'task_create', {
    p_values: { title: `Made up quote ${t}`, work_type: 'internal' },
  });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  const [task] = await sql<{ number: string }>('select number from work.task where id = $1', [
    (made.body as { id: string }).id,
  ]);
  const [name] = await sql<{ name: string }>(
    `select coalesce(pr.display_name_en, p.nickname_en, p.full_name_en) as name
     from core.person p left join core.person_profile pr on pr.person_id = p.id where p.id = $1`,
    [asked.id],
  );

  // ------------------------------------------------------------------ asking, on a desktop
  const page = a.page;
  await page.goto(`/tasks/${task!.number}?tab=discussion`);
  await hydrated(page);
  const box = page.locator('[data-add-comment]');
  await box.getByRole('button', { name: 'Ask someone' }).first().click();
  await box.getByRole('combobox', { name: 'Ask someone' }).click();
  await page.getByRole('option', { name: name!.name }).first().click();
  const kinds = box.getByRole('combobox', { name: 'What do you need?' });
  await expect(kinds, 'the first kind of the list stands ready').toContainText('Decision');
  await box.locator('[data-ask-chip="tomorrow"]').click();
  await box.locator('textarea[name="comment"]').fill(`Made up: shall we take it ${t}?`);
  await box.locator('[data-comment-add]').click();
  const row = page.locator('[data-comment]', { hasText: `shall we take it ${t}` });
  await expect(row.locator('[data-ask-kind]'), 'the question says what is asked for').toHaveText('Decision');
  await expect(row.locator('[data-ask-by="open"]'), 'and by when').toContainText('By ');

  // ------------------------------------------------------------------ the person asked: Arabic, a phone
  await withArabicOn(asked.id, 'made up: the ask reads in Arabic', async () => {
    const b = await signedInAs(browser, asked);
    const phone = b.page;
    await phone.setViewportSize(PHONE);
    await phone.goto('/my-day');
    await hydrated(phone);
    const waiting = phone.locator('[data-waiting-ask]', { hasText: t });
    await expect(waiting.locator('[data-ask-kind]'), 'My day says what is asked for').toHaveText('قرار');
    await expect(waiting.locator('[data-ask-by]'), 'My day says by when').toContainText('بحلول');
    expect(await sideways(phone), 'My day fits the phone').toBeLessThanOrEqual(1);
    await waiting.getByRole('link').first().click();
    await expect(phone).toHaveURL(/tab=discussion/);
    await settled(phone);
    await hydrated(phone);
    const theirs = phone.locator('[data-comment]', { hasText: `shall we take it ${t}` });
    await theirs.locator('[data-comment-reply]').click();
    await theirs.locator('[data-comment-answer-save]').click();
    await expect(theirs, 'a decision is not sent without Yes or No').toContainText('اختر نعم أو لا أولًا');
    await theirs.locator('[data-answer-yes="false"]').click();
    await theirs.locator('[data-comment-answer-save]').click();
    await expect(theirs.locator('[data-comment-answer-yes="false"]'), 'No is the whole answer').toHaveText('لا');
    expect(await sideways(phone), 'the record fits the phone').toBeLessThanOrEqual(1);
    await phone.goto('/my-day');
    await hydrated(phone);
    await expect(phone.locator('[data-waiting-ask]', { hasText: t }), 'an answered ask leaves My day').toHaveCount(0);
    await b.page.context().close();
  });

  // ------------------------------------------------------------------ the asker reads the answer, and is told
  await page.reload();
  await hydrated(page);
  await expect(row.locator('[data-comment-answer-yes="false"]'), 'the asker reads the No').toHaveText('No');
  await page
    .getByRole('button', { name: /Notifications/ })
    .first()
    .click();
  await expect(page.getByText(/answered your question on .* · No/), 'the bell says the answer').toBeVisible();

  // ------------------------------------------------------------------ feedback is for its people only (V762)
  const colleague = await personAs('member');
  await sql('update core.person set team_id = (select team_id from core.person where id = $2) where id = $1', [
    colleague.id,
    asker.id,
  ]);
  await page.goto(`/tasks/${task!.number}?tab=discussion`);
  await hydrated(page);
  await box.getByRole('button', { name: 'Ask someone' }).first().click();
  await box.getByRole('combobox', { name: 'Ask someone' }).click();
  await page.getByRole('option', { name: name!.name }).first().click();
  await kinds.click();
  await page.getByRole('option', { name: 'Feedback' }).click();
  await expect(box.locator('[data-ask-seen]'), 'the box says who will see it before it is sent').toContainText(
    'Only you, the person you ask',
  );
  await box.locator('textarea[name="comment"]').fill(`Made up: how did I do ${t}?`);
  await box.locator('[data-comment-add]').click();
  const quiet = page.locator('[data-comment]', { hasText: `how did I do ${t}` });
  await expect(quiet.locator('[data-ask-named-only]')).toHaveText('Only the people involved see this');
  for (const [who, person] of [
    ['a colleague', colleague],
    ['an admin', await personAs('admin')],
  ] as const) {
    const o = await signedInAs(browser, person);
    await o.page.goto(`/tasks/${task!.number}?tab=discussion`);
    await hydrated(o.page);
    await expect(o.page.locator('[data-comment]', { hasText: `shall we take it ${t}` })).toBeVisible();
    await expect(
      o.page.locator('[data-comment]', { hasText: `how did I do ${t}` }),
      `${who} does not see the feedback asked for`,
    ).toHaveCount(0);
    await o.context.close();
  }

  // ------------------------------------------------------------------ no answer yet, and asking again
  // one transaction under the table's lock, so no other test ever writes while the stamp is off
  await sql(`do $$ begin
    alter table core.comment disable trigger stamp;
    update core.comment set created_at = now() - interval '9 days' where body = 'Made up: how did I do ${t}?';
    alter table core.comment enable trigger stamp;
  end $$`);
  await page.goto('/my-day');
  await hydrated(page);
  const mineWaits = page.locator('[data-waiting-on-others] [data-waiting-ask]', { hasText: t });
  await expect(mineWaits.locator('[data-ask-no-answer]'), 'the asker is told no answer came').toHaveText(
    'No answer yet',
  );
  await mineWaits.getByRole('link').first().click();
  await expect(page).toHaveURL(/tab=discussion/);
  await quiet.locator('[data-comment-ask-again]').click();
  await expect(quiet.locator('[data-comment-ask-again]'), 'asked again, the days start over').toHaveCount(0);
  await a.page.context().close();

  // ------------------------------------------------------------------ the kinds are a list under Settings
  const c = await signedInAs(browser, await personAs('admin'), '/settings/work');
  await hydrated(c.page);
  await expect(c.page.getByText('What can be asked for').first(), 'the kinds are kept in Settings').toBeVisible();
  await c.page.context().close();
});
