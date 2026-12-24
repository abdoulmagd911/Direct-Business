/**
 * Landing 79 — the numbered reports (boards 46 to 52) on the real app and the local stack: a manager starts a month's
 * report, types a challenge, issues it with the next number and finds it closed for good; a member reads it and cannot
 * write; it leaves as a CSV, a PowerPoint and a printed page, in English and in Arabic; an admin sets up a kind by
 * clicks, on a 375 px phone. The Arabic screens are in landing-79-reports-arabic.alone.spec.ts. Every value is made up.
 * Sabotage: tests/sabotage/landing-79-e2e.mjs.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { hydrated, personAs, signedInAs, tag } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { seedTeam, shot } from './support/landing-78';
import { signIn, sql } from './support/stack';
import { small } from './support/taps';

// One after another: the numbers are one line for everyone, and an admin who saves the set-up while another case issues
// a report is told, rightly, that the next number is used by now.
test.describe.configure({ mode: 'default' });

const section = (page: Page, type: string) => page.locator(`[data-report-section="${type}"]`);
const file = async (page: Page, click: () => Promise<void>) => {
  const [d] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: d.suggestedFilename(), body: readFileSync(await d.path()) };
};

async function start(page: Page, kind: string) {
  await page.getByRole('button', { name: 'New report' }).click();
  await page.getByRole('dialog').getByLabel('Report', { exact: true }).click();
  await page.getByRole('option', { name: `${kind} report` }).click();
  await page.getByRole('button', { name: 'Start report' }).click();
  await expect(page).toHaveURL(/\/reports\/[0-9a-f-]{36}$/);
  await hydrated(page);
}

test('a manager starts a month’s report, types in it and issues it; then nobody can change it', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const word = tag();
  const { manager, member } = await seedTeam(word);
  const [closed] = await sql<{ id: string }>(
    `insert into core.role (key, name_en, name_ar, is_admin) values ($1, $1, $1, false) returning id`,
    [`l79_${word}`],
  );
  // a made-up role that opens Reports and nothing the figures come from
  await sql(
    `insert into core.role_page_level (role_id, page_key, level, created_by) values ($1, 'reports', 'view', $2)`,
    [closed!.id, manager.id],
  );
  await sql(`update core.person set role_id = $1 where id = $2`, [closed!.id, member.id]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, manager.email, '/reports');
  await hydrated(page);
  await expect(page.getByRole('link', { name: 'Edit sections' }), 'only an admin sets reports up').toHaveCount(0);
  await expect(page.getByText(/^No report in 20\d\d yet$/)).toBeVisible();

  // the month offered first is the last one that is over, so it can be issued today
  await start(page, 'Monthly');
  await expect(page.locator('[data-report-number]')).toHaveText('Draft');
  await expect(page.locator('[data-report-section]')).toHaveCount(6);
  await section(page, 'challenges').getByRole('button', { name: 'Edit Challenges' }).click();
  await page.getByLabel('Line 1', { exact: true }).fill(`Made-up challenge ${word}`);
  await page.getByRole('button', { name: 'Add line' }).click();
  await page.getByLabel('Line 2', { exact: true }).fill(`Made-up solved ${word}`);
  await page.getByRole('switch', { name: 'Line 2 is solved' }).click();
  await shot(page, 'r-lines-1440');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(section(page, 'challenges').locator('[data-report-line]')).toHaveCount(2);
  await expect(section(page, 'challenges').locator('[data-report-line]').first()).toContainText('Open');
  await expect(section(page, 'challenges').locator('[data-report-line]').last()).toContainText('Solved');
  await shot(page, 'r-draft-1440');
  const url = new URL(page.url()).pathname;

  // a member does not see the draft, not even by its address
  const m = await signedInAs(browser, member, '/reports');
  await expect(m.page.getByText(/^No report in 20\d\d yet$/)).toBeVisible();
  await expect(m.page.getByRole('button', { name: 'New report' })).toHaveCount(0);
  await m.page.goto(url);
  await expect(m.page.locator('[data-report-sheet]')).toHaveCount(0);

  await page.locator('[data-report-issue]').click();
  const box = page.getByRole('alertdialog');
  await expect(box).toContainText('An issued report can no longer be changed.');
  await box.getByRole('button', { name: 'Issue report' }).click();
  await expect(page.locator('[data-report-number]')).toHaveText(/^\S*\d+$/);
  const number = (await page.locator('[data-report-number]').textContent())!;
  await expect(page.locator('[data-report-issue]')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /^Edit |^Change report|^Remove/ }),
    'nothing left to change',
  ).toHaveCount(0);
  // read in the notice of the issue itself: counting every Undo on the page waits until the notices are gone, and then
  // finds none whatever they offered
  const notice = page.locator('[data-sonner-toast]').filter({ hasText: / issued/ });
  await expect(notice).toBeVisible();
  await expect(notice, 'an issue is not undone').not.toContainText('Undo');
  await page.reload();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, 'r-issued-1440');

  // the member reads it, without the money: no Finance, no figures
  await m.page.goto(url);
  await expect(section(m.page, 'challenges')).toContainText(`Made-up challenge ${word}`);
  await expect(section(m.page, 'results')).toContainText('Not open to you');
  await expect(m.page.locator('[data-report-tile]')).toHaveCount(0);

  // and the list holds it with its number, its issuer and its files
  await page.goto('/reports');
  await hydrated(page);
  const row = page.locator('[data-reports-table] [data-report-row]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(number);
  await expect(row).toContainText(manager.name);
  await shot(page, 'r-list-1440');
  await page.getByRole('button', { name: `Download ${number}` }).click();
  const csv = await file(page, () => page.getByRole('menuitem', { name: 'CSV' }).click());
  expect(csv.name).toBe(`${number}.csv`);
  expect(csv.body.toString('utf8')).toContain(`Made-up challenge ${word}`);

  // the Overview shows it, and opens it
  await page.goto('/overview');
  await page.locator('[data-overview-block="reports"]').getByRole('link', { name: number }).click();
  await expect(page).toHaveURL(new RegExp(url));
  await m.context.close();
});

test('a report leaves as slides and on paper, in English or in Arabic, on an English screen', async ({ page }) => {
  test.setTimeout(240_000);
  const { manager } = await seedTeam(tag());
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, manager.email, '/reports');
  await hydrated(page);
  await start(page, 'Quarterly');
  // a quarter keeps its sections closed but the last
  await expect(section(page, 'plan_indicators').locator('[data-report-body]')).toBeVisible();
  await expect(section(page, 'pipeline').locator('[data-report-body]')).toBeHidden();
  await section(page, 'pipeline').getByRole('button', { name: 'Pipeline' }).click();
  await expect(section(page, 'pipeline').locator('[data-report-body]')).toBeVisible();
  // the target of a figure Finance counts is typed; what it came to is not
  await section(page, 'plan_indicators').getByRole('button', { name: 'Edit Plan indicators' }).click();
  await expect(page.locator('[data-edit-figure="revenue"]').getByLabel('Actual')).toHaveCount(0);
  await page.locator('[data-edit-figure="revenue"]').getByLabel('Target').fill('1,200.50');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-report-indicator="revenue"]')).toContainText('1,200.5');
  await shot(page, 'r-quarter-1440');

  const slides = await file(page, () => page.locator('[data-export="pptx"]').click());
  expect(slides.name).toMatch(/^Quarterly-report-Q[1-4]-20\d\d\.pptx$/);
  expect(slides.body.subarray(0, 2).toString()).toBe('PK');
  if (process.env.L79_SHOTS) writeFileSync(`${process.env.L79_SHOTS}/r-quarter.pptx`, slides.body);

  await page.locator('[data-pill="ar"]').click();
  await expect(page.locator('[dir="rtl"] > [data-report-sheet]')).toContainText('مؤشرات الخطة');
  await expect(page.locator('html'), 'the screen stays in English').toHaveAttribute('dir', 'ltr');
  await expect(page.locator('[data-report-sheet]').getByRole('button', { name: /Edit|تعديل/ })).toHaveCount(0);
  await shot(page, 'r-quarter-ar-sheet-1440');

  // on paper: the sheet alone, every section open
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('[data-drawer]')).toBeHidden();
  await expect(page.locator('[data-day-banner]')).toBeHidden();
  await expect(page.locator('[data-report-export]')).toBeHidden();
  await expect(page.locator('[data-report-body]:visible')).toHaveCount(7);
  if (process.env.L79_SHOTS)
    await page.pdf({ path: `${process.env.L79_SHOTS}/r-quarter-ar.pdf`, preferCSSPageSize: true });
});

test('on a phone an admin sets up a kind of report by clicks: name, sections, number, and it can go again', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const name = `Made Up ${tag()}`;
  const admin = await personAs('admin');
  await page.setViewportSize(PHONE);
  await signIn(page, admin.email, '/reports');
  await hydrated(page);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await small(page)).toEqual([]);
  await shot(page, 'r-list-375');
  await page.locator('[data-reports-edit]:visible').click();
  const box = page.getByRole('dialog', { name: 'Edit reports' });
  await expect(box).toBeVisible();
  await shot(page, 'r-edit-375');
  await box.getByRole('button', { name: 'Add report' }).click();
  await expect(box.getByText('Give it a name')).toBeVisible();
  await box.getByLabel('Name', { exact: true }).fill(name);
  await box.getByRole('switch', { name: 'Show Pipeline' }).click();
  await box.getByRole('button', { name: 'Move KPI pace up' }).click();
  await box.getByRole('button', { name: 'Remove Achievements' }).click();
  await box.getByLabel('Name of Results').fill('Made-up results');
  await box.getByRole('button', { name: 'Add section' }).click();
  await page.getByRole('menuitem', { name: 'Notes' }).click();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await small(page)).toEqual([]);
  await box.getByRole('button', { name: 'Save' }).click();
  await expect(box).toHaveCount(0);
  await expect(page.locator(`[data-view]`).filter({ hasText: name })).toBeVisible();

  await page.locator('[data-reports-edit]:visible').click();
  await box.getByRole('button', { name, exact: true }).click();
  const rows = box.getByRole('list', { name: 'Sections' }).getByRole('listitem');
  await expect(rows.first().getByLabel('Name of KPI pace')).toBeVisible();
  await expect(box.getByLabel('Name of Results')).toHaveValue('Made-up results');
  await expect(box.getByRole('switch', { name: 'Show Pipeline' })).not.toBeChecked();
  await expect(box.getByLabel('Name of Achievements')).toHaveCount(0);
  await box.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(box).toHaveCount(0);
  await expect(page.locator(`[data-view]`).filter({ hasText: name })).toHaveCount(0);
  const [kept] = await sql<{ n: string }>(
    `select count(*) n from report.kind where name_en in ('Monthly', 'Quarterly') and deleted_at is null`,
  );
  expect(Number(kept!.n), 'the starting kinds are untouched').toBe(2);
});

test('the monthly summary and the KPI pace stay, one tab away, and an old link still opens the summary', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { manager } = await seedTeam(tag());
  await signIn(page, manager.email, '/reports?month=2026-10');
  await expect(page).toHaveURL(/\/reports\/summary\?month=2026-10$/);
  await expect(page.getByRole('heading', { name: 'Monthly summary' })).toBeVisible();
  await page.getByRole('link', { name: 'KPI pace' }).click();
  await expect(page).toHaveURL(/\/reports\/kpi-pace\?month=2026-10$/);
  await page.locator('#main').getByRole('link', { name: 'Issued reports' }).click();
  await expect(page).toHaveURL(/\/reports$/);
});
