/**
 * Landing 82 (V734) in the browser: the same year's achievements are three numbers — mine, my team's, my department's —
 * and each screen says whose its number is: Reports, Achievements (with and without Mine), the Vision board, the
 * Overview and a numbered report. Wide and at 375 px. Every value is made up. Sabotage: tests/sabotage/landing-82-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { doorOf, hydrated, personAs, signedInAs, tag, today } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { seedVision } from './support/landing-74';
import { sql } from './support/stack';

test('every achievement figure says whose it is: mine, my team, my department, all', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const seed = await seedVision(page, browser);
  try {
    const t = tag();
    const [team] = await sql<{ id: string }>(
      `insert into core.team (department_id, code, name_en, name_ar)
         select department_id, $2, $3, $4 from core.person where id = $1 returning id`,
      [seed.member.id, `l82_${t}`, `Made Up Team ${t}`, `فريق تجريبي ${t}`],
    );
    const mate = await personAs('member');
    await sql(
      `update core.person set team_id = $2, department_id = (select department_id from core.team where id = $2)
        where id = any($1::uuid[])`,
      [[seed.member.id, mate.id], team!.id],
    );
    const other = await signedInAs(browser, mate);
    await doorOf(other.context)('achievement_log', {
      p_values: { category: 'PROBLEM', title: `Made-up mate ${t}`, happened_on: today() },
    });
    await other.context.close();
    const [dept] = await sql<{ n: number }>(
      `select count(*)::int as n from perf.achievement a join perf.plan p on p.id = a.plan_id
         where p.department_id = (select department_id from core.person where id = $1) and a.deleted_at is null
           and extract(year from a.happened_on) = extract(year from core.riyadh_today())`,
      [seed.member.id],
    );
    expect(dept!.n, 'the department has more than the team').toBeGreaterThanOrEqual(2);

    // ---------------------------------------------------------------- the member: three figures, three owners
    const m = await signedInAs(browser, seed.member, '/kpis/achievements');
    const mp = m.page;
    for (const size of [{ width: 1440, height: 900 }, PHONE]) {
      await mp.setViewportSize(size);
      await mp.goto('/kpis/achievements');
      await hydrated(mp);
      await expect(mp.locator('[data-achievements-total]')).toHaveText('2 achievements');
      await expect(mp.locator('[data-whose]'), 'the list says it is the team’s').toHaveText('· My team');
      await mp.goto('/kpis/achievements?mine=1');
      await hydrated(mp);
      await expect(mp.locator('[data-achievements-total]')).toHaveText('1 achievement');
      await expect(mp.locator('[data-whose]'), 'with Mine on it says mine').toHaveText('· Mine');
      await mp.goto('/reports/summary');
      await hydrated(mp);
      await expect(mp.locator('[data-report-count]')).toBeVisible();
      await expect(mp.locator('[data-whose]').first(), 'Reports says it is the team’s').toHaveText('· My team');
      expect(await sideways(mp)).toBeLessThanOrEqual(0);
    }
    await mp.setViewportSize({ width: 1440, height: 900 });
    await mp.goto('/reports/vision');
    await hydrated(mp);
    await expect(mp.locator('[data-vision-column="column_work"] [data-whose]'), 'the Vision board: mine').toHaveText(
      'Mine · 1 this year',
    );
    const year = mp.locator('[data-vision-block="department_year"]');
    await expect(year.locator('[data-whose]'), 'the Vision board: my department').toHaveText('My department');
    const figure = year.locator('[data-vision-tile="achievements"]');
    await expect(figure).toContainText('Achievements this year');
    await expect(figure.locator('dd')).toHaveText(String(dept!.n));
    // the longest word keeps to one line where the column is narrowest
    await mp.setViewportSize({ width: 1280, height: 800 });
    const lines = await figure.locator('dt').evaluate((e) => {
      const word = document.createRange();
      word.setStart(e.firstChild!, 0);
      word.setEnd(e.firstChild!, 'Achievements'.length);
      return word.getClientRects().length;
    });
    expect(lines, 'a tile never breaks inside a word').toBe(1);
    await m.context.close();

    // ---------------------------------------------------------------- the manager: the Overview and a numbered report
    const b = await signedInAs(browser, seed.manager, '/overview/arrange?view=team');
    const bp = b.page;
    await hydrated(bp);
    await bp.getByRole('switch', { name: 'Show Achievements' }).click();
    await bp.locator('section').getByRole('button', { name: 'Save' }).click();
    await expect(bp).toHaveURL(/\/overview\?view=team$/);
    await expect(
      bp.locator('[data-overview-block="achievements"]').first(),
      'the Overview’s Team view says it is the department’s',
    ).toContainText('My department');
    await bp.goto('/reports');
    await hydrated(bp);
    await bp.getByRole('button', { name: 'New report' }).click();
    await bp.getByRole('dialog').getByLabel('Report', { exact: true }).click();
    await bp.getByRole('option', { name: 'Monthly report' }).click();
    await bp.getByRole('button', { name: 'Start report' }).click();
    await expect(bp).toHaveURL(/\/reports\/[0-9a-f-]{36}$/);
    await expect(
      bp.locator('[data-report-section="achievements"] [data-whose="department"]'),
      'a numbered report says it is the department’s',
    ).toHaveText('Department ·');
    await bp.setViewportSize(PHONE);
    expect(await sideways(bp)).toBeLessThanOrEqual(0);
    await b.context.close();

    // ---------------------------------------------------------------- an admin sees every department's
    await page.goto('/kpis/achievements');
    await hydrated(page);
    await expect(page.locator('[data-whose]'), 'an admin’s list is every department’s').toHaveText('· All departments');
  } finally {
    await seed.close();
  }
});
