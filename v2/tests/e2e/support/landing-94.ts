/** Landing 94's steps, in either language: a month's report issued, corrected, and issued again. Values are made up. */
import { expect, type Page } from '@playwright/test';
import { hydrated } from './landing-32';
import { sql } from './stack';

const REPORT = /\/reports\/[0-9a-f-]{36}$/;

/** The challenges of a draft, one line: the first is written over. */
export async function typeChallenge(page: Page, body: string) {
  const section = page.locator('[data-report-section="challenges"]');
  await section.getByRole('button').first().click();
  await page.locator('[data-edit-line] textarea').first().fill(body);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^(Save|حفظ)$/ })
    .click();
  await expect(section.locator('[data-report-line]')).toContainText(body);
}

export async function issue(page: Page, says?: string) {
  await page.locator('[data-report-issue]').click();
  const box = page.getByRole('alertdialog');
  if (says) await expect(box).toContainText(says);
  await box.getByRole('button', { name: /^(Issue report|إصدار التقرير)$/ }).click();
  await expect(page.locator('[data-report-issue]')).toHaveCount(0);
}

/** The last month that is over, started from the list, typed in and issued. */
export async function issuedMonth(page: Page, challenge: string): Promise<{ number: string; url: string }> {
  await hydrated(page);
  await page.getByRole('button', { name: /^(New report|تقرير جديد)$/ }).click();
  await page.getByRole('button', { name: /^(Start report|بدء التقرير)$/ }).click();
  await expect(page).toHaveURL(REPORT);
  await hydrated(page);
  await typeChallenge(page, challenge);
  await issue(page);
  await expect(page.locator('[data-report-number]')).toHaveText(/\d$/);
  return { number: (await page.locator('[data-report-number]').textContent())!, url: new URL(page.url()).pathname };
}

/** From an issued report to the draft of its next version. */
export async function correct(page: Page, reason: string) {
  const from = page.url();
  await page.locator('[data-report-correct]').click();
  await page.locator('[data-reason]').fill(reason);
  await page.locator('[data-reason-save]').click();
  await expect(page).not.toHaveURL(from);
  await expect(page.locator('[data-report-version]')).toBeVisible();
  await hydrated(page);
}

/** An achievement of the report's department and month, logged after the issue, in a made-up plan of its own. */
export async function lateAchievement(report: string, owner: string, title: string) {
  const [plan] = await sql<{ id: string }>(
    `insert into perf.plan (department_id, year, name)
     select department_id, extract(year from period_start)::int, 'Made-up plan' from report.report where id = $1 returning id`,
    [report],
  );
  await sql(`select perf.categories_seed($1)`, [plan!.id]);
  await sql(
    `insert into perf.achievement (plan_id, department_id, category_id, number, title, happened_on, owner_id, draft)
     select c.plan_id, r.department_id, c.id, perf.number_for(extract(year from r.period_start)::int), $3, r.period_start + 5, $2, false
     from report.report r join perf.achievement_category c on c.plan_id = $4 and c.code = 'PROBLEM' and c.deleted_at is null
     where r.id = $1`,
    [report, owner, title, plan!.id],
  );
}
