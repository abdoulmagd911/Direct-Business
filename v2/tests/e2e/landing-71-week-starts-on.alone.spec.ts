/**
 * Landing 71 — "Week starts on" reaches the screens (the November review, R31), on the real stack.
 * With the week start left alone, the Tasks calendar and the date box's calendar start their weeks on Sunday. Once
 * the workspace's week starts on Monday (Settings › Work), both start on Monday for a team member who changed
 * nothing — and go back to Sunday when the setting is taken back. It changes a setting of the whole app, so it runs
 * alone, after the others (playwright.config.ts, the `alone` project). Every value is made up.
 * The database's part: WEEK-01. Sabotages: tests/sabotage/landing-71-e2e.mjs.
 */
import { type Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { makePerson, signIn, sql, type TestPerson } from './support/stack';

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
const firstDay = (page: Page) => page.locator('[data-task-calendar] [data-calendar-day]').first();

/** The weekday headings of the date box's calendar, once it is open. */
async function dateBoxHeadings(page: Page): Promise<string[]> {
  await page.goto('/tasks/new');
  await hydrated(page);
  await page.locator('[data-due-calendar]').click();
  const grid = page.getByRole('grid');
  await expect(grid, "the date box's calendar opens").toBeVisible();
  return grid.locator('[aria-hidden="true"].grid-cols-7 span').allTextContents();
}

test('the calendars start their weeks on the day the workspace set, and on Sunday until it sets one', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const admin = await makePerson({ admin: true });
  const member = await memberWithTeam();
  await signIn(page, member.email, '/tasks?layout=calendar&month=2026-10');
  await hydrated(page);
  // 1 Oct 2026 is a Thursday: its week starts on Sunday 27 Sep, or on Monday 28 Sep
  await expect(firstDay(page), 'Sunday first until the workspace says otherwise').toHaveAttribute(
    'data-calendar-day',
    '2026-09-27',
  );
  expect((await dateBoxHeadings(page))[0], "the date box's week starts on Sunday too").toBe('Sun');

  await sql(
    `insert into core.setting (key, value, valid_from, reason, created_by)
       values ('work.week_starts_on', '"monday"'::jsonb, current_date, 'Made-up reason: the week starts on Monday', $1)`,
    [admin.id],
  );
  try {
    await page.goto('/tasks?layout=calendar&month=2026-10');
    await hydrated(page);
    await expect(firstDay(page), 'Monday first once the workspace set it').toHaveAttribute(
      'data-calendar-day',
      '2026-09-28',
    );
    await expect(
      page.locator('[data-task-calendar] [data-calendar-day]'),
      'whole weeks: October 2026 from Monday 28 Sep to Sunday 1 Nov',
    ).toHaveCount(35);
    await expect(page.locator('[data-task-calendar] [data-calendar-day]').last()).toHaveAttribute(
      'data-calendar-day',
      '2026-11-01',
    );
    const heads = await dateBoxHeadings(page);
    expect(heads[0], "the date box's week starts on Monday").toBe('Mon');
    expect(heads, 'seven headings').toHaveLength(7);
  } finally {
    await sql(
      `update core.setting set deleted_at = now(), delete_reason = 'made-up test'
        where key = 'work.week_starts_on' and reason like 'Made-up reason%' and deleted_at is null`,
    );
  }
  await page.goto('/tasks?layout=calendar&month=2026-10');
  await hydrated(page);
  await expect(firstDay(page), 'and Sunday again once the setting is taken back').toHaveAttribute(
    'data-calendar-day',
    '2026-09-27',
  );
});
