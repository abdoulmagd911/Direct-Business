/**
 * Landing 95 — a long title in a paste of past achievements (V866): on a phone, a title of 290 letters is saved with
 * the rows beside it, one of 312 says on its line that it is 12 letters too long, and the same paste again finds the
 * long row "Saved before". Every row is made up (rule 7). Sabotage: tests/sabotage/grid.mjs (its unit test).
 */
import { expect, test } from '@playwright/test';
import { personAs, PHONE, sideways } from './support/landing-34';
import { signIn, sql } from './support/stack';

test('a long title is saved, and one too long says by how much', async ({ page }) => {
  test.setTimeout(120_000);
  const boss = await personAs('manager');
  const tag = boss.id.slice(0, 8);
  await sql(
    `with t as (insert into core.team (department_id, code, name_en, name_ar)
                select department_id, 'l95t_' || $2::text, 'Made-up desk', 'فريق مختلق' from core.person where id = $1
                returning id)
     update core.person set team_id = (select id from t) where id = $1`,
    [boss.id, tag],
  );
  const [{ d }] = (await sql<{ d: string }>(`select department_id as d from core.person where id = $1`, [boss.id])) as [
    { d: string },
  ];
  await sql(
    `do $$ declare p uuid; begin
       if perf.plan_of('${d}', 2025) is null then
         insert into perf.plan (department_id, year, name) values ('${d}', 2025, 'Made-up plan 2025') returning id into p;
         perform perf.categories_seed(p);
       end if;
     end $$`,
  );
  const long = (n: number) => `${tag} ` + 'م'.repeat(n - tag.length - 1);
  const rows = [
    ['Title', 'Category'],
    [`Made-up award ${tag}`, 'Awards'],
    [long(290), 'Awards'],
    [long(312), 'Awards'],
  ];
  const grid = page.locator('[data-past-work-grid="achievements"]');
  const pasteAgain = () => grid.locator('[data-past-work-paste]').fill(rows.map((r) => r.join('\t')).join('\n'));

  await page.setViewportSize(PHONE);
  await signIn(page, boss.email, '/kpis/achievements/past');
  await page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
  await grid.getByLabel('Source report').click();
  await page.getByRole('option', { name: 'BD monthly' }).click();
  await grid.getByLabel('Which report').click();
  await page.getByRole('option', { name: 'October 2025' }).click();
  await pasteAgain();
  await expect(grid.locator('[data-past-work-summary]')).toContainText('2 rows ready · 1 refused');
  await expect(grid.locator('[data-line="4"]')).toContainText('Title too long by 12 letters (300 at most)');
  expect(await sideways(page), 'nothing scrolls sideways').toBeLessThanOrEqual(0);
  await grid.locator('[data-past-work-save]').click();
  await expect(page.locator('[data-sonner-toast]', { hasText: '2 rows saved as past work' })).toBeVisible();
  const saved = await sql<{ n: number }>(
    `select length(title) as n from perf.achievement where title like $1 and deleted_at is null order by 1`,
    [`%${tag}%`],
  );
  expect(saved.map((r) => Number(r.n))).toEqual([`Made-up award ${tag}`.length, 290]);

  await pasteAgain();
  await expect(grid.locator('[data-line="3"]')).toContainText('Saved before');
});
