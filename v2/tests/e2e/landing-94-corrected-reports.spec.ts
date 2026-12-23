/**
 * Landing 94 — correcting an issued report on the real app and the local stack (V770 to V773): a manager issues a month,
 * sees what changed since, starts a correction with a reason, issues it as version 2; the first version stays readable
 * and says what replaced it; a member without Finance reads both and no money; the CSV carries the version; on a phone
 * too. The Arabic screens are in landing-94-corrected-reports-arabic.alone.spec.ts. Every value is made up.
 * Sabotage: tests/sabotage/landing-94.mjs.
 */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { hydrated, signedInAs, tag } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { seedTeam, shot } from './support/landing-78';
import { correct, issue, issuedMonth, typeChallenge } from './support/landing-94';
import { signIn, sql } from './support/stack';
import { small } from './support/taps';

test('an issued report is corrected by its next version, and the first stays readable', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const word = tag();
  const { manager, member } = await seedTeam(word);
  const [closed] = await sql<{ id: string }>(
    `insert into core.role (key, name_en, name_ar, is_admin) values ($1, $1, $1, false) returning id`,
    [`l94_${word}`],
  );
  // a made-up role that opens Reports and nothing the figures come from
  await sql(
    `insert into core.role_page_level (role_id, page_key, level, created_by) values ($1, 'reports', 'view', $2)`,
    [closed!.id, manager.id],
  );
  await sql(`update core.person set role_id = $1 where id = $2`, [closed!.id, member.id]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, manager.email, '/reports');
  const { number, url } = await issuedMonth(page, `Made-up delay ${word}`);
  await expect(page.locator('[data-report-since]'), 'nothing has changed yet').toHaveCount(0);

  // an achievement of that month is logged late: the issued report says so and stays as it was
  await sql(
    `insert into perf.achievement (department_id, category_id, person_id, title, happened_on, created_by, draft)
     select r.department_id, c.id, $2, $3, r.period_start + 5, $2, false
     from report.report r, lateral (select id from perf.achievement_category where scope <> 'personal' and deleted_at is null
       and plan_id in (select id from perf.plan where department_id = r.department_id) order by sort limit 1) c
     where r.id = $1`,
    [url.split('/').pop(), manager.id, `Made-up late one ${word}`],
  );
  await page.reload();
  await hydrated(page);
  const since = page.locator('[data-report-since]');
  await expect(since).toContainText('1 change since it was issued');
  await since.locator('summary').click();
  await expect(since.locator('[data-report-change]')).toContainText('Added: ');
  await shot(page, 'l94-since-1440');

  // a correction needs its reason
  await page.locator('[data-report-correct]').click();
  await expect(page.locator('[data-reason-save]')).toBeDisabled();
  await page.keyboard.press('Escape');
  await correct(page, `Made-up reason ${word}`);
  const second = new URL(page.url()).pathname;
  await expect(page.locator('[data-report-version]')).toContainText(`Version 2, corrects \u2066${number}\u2069`);
  await expect(page.locator('[data-report-version]')).toContainText(`Made-up reason ${word}`);
  await expect(page.locator('[data-report-section="challenges"]')).toContainText(`Made-up delay ${word}`);
  await typeChallenge(page, `Made-up delay, put right ${word}`);
  await expect(page.locator('[data-report-changes]')).toContainText(`Taken out: Made-up delay ${word}`);
  await expect(page.locator('[data-report-changes]')).toContainText(`Added: Made-up delay, put right ${word}`);

  // the issued one leads to the draft, and nobody starts a second
  await page.goto(url);
  await expect(page.locator('[data-report-correct]')).toHaveCount(0);
  await page.locator('[data-report-correction]').click();
  await expect(page).toHaveURL(new RegExp(second));
  await hydrated(page);
  await issue(page, `\u2066${number}\u2069 stays readable and is marked as replaced.`);
  await expect(page.locator('[data-report-number]')).toHaveText(`${number}-V2`);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, 'l94-version-2-1440');
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('[data-export="csv"]').click()]);
  expect(d.suggestedFilename()).toBe(`${number}-V2.csv`);
  const csv = readFileSync(await d.path(), 'utf8');
  expect(csv).toContain('"Version","2"');
  expect(csv).toContain(`Made-up reason ${word}`);

  // the first version: as it was issued, and replaced
  await page.goto(url);
  await expect(page.locator('[data-report-version]')).toContainText(`Replaced by \u2066${number}-V2\u2069`);
  await expect(page.locator('[data-report-section="challenges"]')).toContainText(`Made-up delay ${word}`);
  await expect(page.locator('[data-report-correct], [data-report-since], [data-report-issue]')).toHaveCount(0);
  await shot(page, 'l94-replaced-1440');
  await page.goto('/reports');
  const rows = page.locator('[data-reports-table] [data-report-row]');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(`${number}-V2`);
  await expect(rows.last()).toContainText('Replaced');
  await expect(page.getByText(/^1 issued in 20\d\d$/), 'one report, in two versions').toBeVisible();
  await shot(page, 'l94-list-1440');

  // a member without Finance: both versions, the reason, and that something may be missing from the list
  const m = await signedInAs(browser, member, second);
  await m.page.setViewportSize(PHONE);
  await expect(m.page.locator('[data-report-version]')).toContainText(`Made-up reason ${word}`);
  await expect(m.page.locator('[data-report-changes]')).toContainText('Some sections are not open to you');
  await expect(m.page.locator('[data-report-changes]')).not.toContainText('SAR');
  await expect(m.page.locator('[data-report-correct]')).toHaveCount(0);
  await m.page.getByRole('link', { name: number, exact: true }).click();
  await expect(m.page.locator('[data-report-version]')).toContainText('Replaced by');
  await m.context.close();
});

test('a report is corrected on a phone', async ({ page }) => {
  test.setTimeout(240_000);
  const word = tag();
  const { manager } = await seedTeam(word);
  await page.setViewportSize(PHONE);
  await signIn(page, manager.email, '/reports');
  await issuedMonth(page, `Made-up delay ${word}`);
  await correct(page, `Made-up reason ${word}`);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await small(page), 'nothing too small to press').toEqual([]);
  await shot(page, 'l94-draft-375');
  await issue(page);
  await expect(page.locator('[data-report-number]')).toHaveText(/-V2$/);
  await page.goto('/reports');
  await expect(page.locator('[data-reports-cards] [data-report-row]')).toHaveCount(2);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, 'l94-list-375');
});
