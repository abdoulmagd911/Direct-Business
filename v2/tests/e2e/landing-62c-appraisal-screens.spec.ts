/**
 * Landing 62c — the appraisal's screens (the owner's order of 22 Dec 2026; V668, V667, V96, V515). One appraisal runs
 * its six steps on the screens: an admin is told in plain words who cannot be started for want of a manager; a manager
 * starts one and opens the self step; the person scores themselves section by section, saves and sends it, without
 * seeing the manager's column; the manager scores and moves it to calibration, where the person now reads the
 * manager's column, the result and its grade, and acknowledges; the manager locks it, after which the page offers
 * nothing; the list shows the two scores side by side and gives the HR file; a colleague is refused; and nothing
 * scrolls sideways at a phone's width. Every template, name and number is made up (rule 7).
 * Sabotage: tests/sabotage/landing-62c-e2e.mjs.
 */
import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { cutOff, PHONE, sideways } from './support/landing-34';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
const DESK = { width: 1440, height: 900 };

async function ok(ctx: BrowserContext, fn: string, args: Record<string, unknown>) {
  const r = await callAs(ctx, fn, args);
  expect(r.status, `${fn}: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body as Record<string, unknown>;
}

test('one appraisal runs its six steps on the screens, each side in its place', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  const boss = await makePerson();
  const owner = await makePerson();
  const mate = await makePerson();
  const tag = owner.id.slice(0, 8);
  await sql(`update core.person set manager_id = $2 where id = any($1::uuid[])`, [[owner.id, mate.id], boss.id]);

  // ------------------------------------------------------------------ an admin makes a template and opens a cycle
  const a = await browser.newContext({ viewport: DESK });
  const ap = await a.newPage();
  await signIn(ap, admin.email, '/my-day');
  await hydrated(ap);
  await ok(a, 'appraisal_grade_bands_save', {
    p_bands: [
      { from_pct: 0, to_pct: 69.99, label: 'Made-up Low' },
      { from_pct: 70, to_pct: 100, label: 'Made-up Good' },
    ],
  });
  const tpl = (await ok(a, 'appraisal_template_save', { p_id: null, p_name: `Made-up template ${tag}` })).id as string;
  const node = (values: Record<string, unknown>) =>
    ok(a, 'appraisal_template_node_save', { p_template: tpl, p_id: null, p_values: values });
  await node({ kind: 'section', code: 'S1', title_en: 'Made-up section', title_ar: 'قسم مختلق', weight: 50, sort: 1 });
  await node({ kind: 'section', code: 'S2', title_en: 'Made-up shared', title_ar: 'مشترك مختلق', weight: 50, sort: 2 });
  await node({
    kind: 'item',
    parent: 'S1',
    code: 'A',
    title_en: 'Made-up deals',
    title_ar: 'صفقات مختلقة',
    weight: 100,
    target: 100,
    scoring: 'ratio',
    unit: 'deals',
    definition: 'Made-up definition of the deals item',
  });
  await node({
    kind: 'item',
    parent: 'S2',
    code: 'B',
    title_en: 'Made-up teamwork',
    title_ar: 'عمل جماعي مختلق',
    weight: 100,
    scoring: 'rating',
    rating_max: 5,
  });
  const cycleName = `Made-up ${tag}`;
  const cycle = (
    await ok(a, 'appraisal_cycle_open', {
      p_template: tpl,
      p_name: cycleName,
      p_starts: '2026-04-01',
      p_ends: '2027-03-31',
    })
  ).id as string;
  await ap.goto(`/appraisal/scoring?cycle=${cycle}`);
  await hydrated(ap);
  await expect(
    ap.locator(`[data-appraisal-table] [data-appraisal-no-manager="${boss.id}"]`),
    'a person with no manager is listed with the plain reason',
  ).toContainText(`${boss.name} has no manager. Set their manager first, then start the appraisal.`);
  await expect(ap.locator(`[data-appraisal-start="${boss.id}"]`), 'and is not offered Start').toHaveCount(0);
  await expect(ap.locator('[data-section-weight="S1"]'), 'the cycle shows its section weights').toContainText('50%');
  await a.close();

  // ------------------------------------------------------------------ the manager starts it and opens the self step
  const b = await browser.newContext({ viewport: DESK, acceptDownloads: true });
  const bp = await b.newPage();
  await signIn(bp, boss.email, '/my-day');
  await hydrated(bp);
  await bp.goto(`/appraisal/scoring?cycle=${cycle}`);
  await hydrated(bp);
  await expect(bp.locator('[data-appraisal-cycle]'), 'the Scoring tab names the cycle').toHaveAttribute(
    'data-appraisal-cycle',
    cycleName,
  );
  await bp.locator(`[data-appraisal-table] [data-appraisal-start="${owner.id}"]`).click();
  await bp.getByRole('alertdialog').getByRole('button', { name: 'Start', exact: true }).click();
  await bp.waitForURL(/\/appraisal\/[0-9a-f-]{36}$/);
  await hydrated(bp);
  const url = new URL(bp.url()).pathname;
  await expect(
    bp.locator('[data-appraisal-step][aria-current="step"]'),
    'a started appraisal opens at Draft',
  ).toHaveAttribute('data-appraisal-step', 'draft');
  await expect(
    bp.locator('[data-appraisal-side="self"] input'),
    'the manager is not offered the self column',
  ).toHaveCount(0);
  await bp.locator('[data-appraisal-next="self"]').click();
  await bp.getByRole('alertdialog').getByRole('button', { name: 'Open the self step' }).click();
  await expect(bp.locator('[data-appraisal-step][aria-current="step"]')).toHaveAttribute('data-appraisal-step', 'self');

  // ------------------------------------------------------------------ the person scores themselves, saves and sends
  await signIn(page, owner.email, '/my-day');
  await hydrated(page);
  await page.goto(`/appraisal/scoring?cycle=${cycle}`);
  await hydrated(page);
  await page.locator('[data-appraisal-mine] [data-appraisal-open]').click();
  await page.waitForURL(url);
  await hydrated(page);
  await expect(
    page.locator('[data-appraisal-side="manager"]'),
    'the person does not see the manager column before calibration',
  ).toHaveCount(0);
  const itemA = page.locator('[data-appraisal-node="A"]');
  const itemB = page.locator('[data-appraisal-node="B"]');
  await expect(itemA, 'an item shows its definition').toContainText('Made-up definition of the deals item');
  await itemA.locator('[data-appraisal-side="self"] input').fill('ninety');
  await page.locator('[data-appraisal-tab="S2"]').click();
  await expect(itemB, 'a section opens from its tab').toBeVisible();
  await page.locator('[data-appraisal-save]').click();
  await expect(
    itemA.getByRole('alert'),
    'a value that is not a number is refused before it is sent, and its section is opened',
  ).toContainText('Enter numbers only');
  await itemA.locator('[data-appraisal-side="self"] input').fill('90');
  await itemA.locator('[data-appraisal-side="self"] textarea').fill(`Made-up self comment ${tag}`);
  await page.locator('[data-appraisal-tab="S2"]').click();
  await itemB.locator('[data-appraisal-side="self"]').getByRole('combobox').click();
  await page.getByRole('option', { name: '4 of 5' }).click();
  await expect(
    page.locator('[data-appraisal-next="manager_review"]'),
    'the step does not move while changes are unsaved',
  ).toBeDisabled();
  await page.locator('[data-appraisal-save]').click();
  await expect(page.locator('[data-total="self"]'), 'the self score is the weighted roll-up').toContainText('85%');
  await expect(page.locator('[data-appraisal-scored]')).toHaveText('2 of 2 scored');
  await page.locator('[data-appraisal-tab="S1"]').click();
  await expect(itemA.locator('[data-item-points]'), 'an item says what it earns of its share').toHaveText('45 of 50');
  await page.locator('[data-appraisal-next="manager_review"]').click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: `Send to ${boss.name}` })
    .click();
  await expect(page.locator('[data-appraisal-step][aria-current="step"]')).toHaveAttribute(
    'data-appraisal-step',
    'manager_review',
  );
  await expect(page.locator('[data-appraisal-save]'), 'after sending, the person is offered nothing').toHaveCount(0);

  // ------------------------------------------------------------------ the manager scores and moves it to calibration
  await bp.reload();
  await hydrated(bp);
  const bA = bp.locator('[data-appraisal-node="A"]');
  const bB = bp.locator('[data-appraisal-node="B"]');
  await expect(bA.locator('[data-appraisal-side="self"]'), 'the manager reads the person’s own score').toContainText(
    '90 deals',
  );
  await expect(bA.locator('[data-appraisal-side="self"]')).toContainText(`Made-up self comment ${tag}`);
  await bA.locator('[data-appraisal-side="manager"] input').fill('60');
  await bp.locator('[data-appraisal-tab="S2"]').click();
  await bB.locator('[data-appraisal-side="manager"]').getByRole('combobox').click();
  await bp.getByRole('option', { name: '3 of 5' }).click();
  await bp.locator('[data-appraisal-save]').click();
  await expect(bp.locator('[data-total="manager"]'), 'the manager score has its own roll-up').toContainText('60%');
  await bp.locator('[data-appraisal-next="calibration"]').click();
  await bp.getByRole('alertdialog').getByRole('button', { name: 'Move to calibration' }).click();
  await expect(bp.locator('[data-appraisal-step][aria-current="step"]')).toHaveAttribute(
    'data-appraisal-step',
    'calibration',
  );

  // ------------------------------------------------------------------ the list is the calibration view
  await bp.goto(`/appraisal/scoring?cycle=${cycle}`);
  await hydrated(bp);
  const row = bp.locator('[data-appraisal-table] [data-appraisal-row]').filter({ hasText: owner.name });
  await expect(row.locator('[data-self-pct]'), 'the list sets the two scores side by side').toHaveText('85%');
  await expect(row.locator('[data-manager-pct]')).toHaveText('60%');
  await expect(row.locator('[data-gap]'), 'and their gap').toHaveText('-25');
  await expect(row.locator('[data-grade]')).toHaveText('Made-up Low');
  await expect(bp.locator('[data-appraisal-export]'), 'no HR file before anything is locked').toBeDisabled();

  // ------------------------------------------------------------------ the person now reads the manager column and acknowledges
  await page.reload();
  await hydrated(page);
  await expect(
    itemA.locator('[data-appraisal-side="manager"]'),
    'from calibration the person reads the manager column',
  ).toContainText('60 deals');
  await expect(page.locator('[data-result-grade]'), 'and the result with its grade').toHaveText('Made-up Low');
  await expect(page.locator('[data-appraisal-lock]'), 'the person is not offered the lock').toHaveCount(0);
  await page.locator('[data-appraisal-acknowledge]').click();
  await page.getByRole('dialog').getByRole('textbox').fill(`Made-up acknowledgement ${tag}`);
  await page.locator('[data-appraisal-confirm="acknowledge"]').click();
  await expect(page.locator('[data-appraisal-step][aria-current="step"]')).toHaveAttribute(
    'data-appraisal-step',
    'acknowledged',
  );
  await expect(page.locator('[data-signed="person"]')).toContainText(`Made-up acknowledgement ${tag}`);

  // ------------------------------------------------------------------ at a phone's width
  await page.setViewportSize(PHONE);
  await page.reload();
  await hydrated(page);
  expect(await sideways(page), 'one appraisal does not scroll sideways at 375 px').toBeLessThanOrEqual(0);
  const sections = page.locator('[data-appraisal-sections]');
  await expect(sections.getByRole('columnheader', { name: 'Manager' })).toBeVisible();
  expect(await cutOff(sections), 'the Manager column of the result is read without pushing the table').toBe(0);
  await page.goto(`/appraisal/scoring?cycle=${cycle}`);
  await hydrated(page);
  expect(await sideways(page), 'nor does the Scoring tab').toBeLessThanOrEqual(0);

  // ------------------------------------------------------------------ the manager locks it; nothing is offered after
  await bp.goto(url);
  await hydrated(bp);
  await bp.locator('[data-appraisal-lock]').click();
  await bp.getByRole('dialog').getByRole('textbox').fill(`Made-up sign-off ${tag}`);
  await bp.locator('[data-appraisal-confirm="lock"]').click();
  await expect(bp.locator('[data-appraisal-step][aria-current="step"]')).toHaveAttribute(
    'data-appraisal-step',
    'locked',
  );
  await expect(bp.locator('[data-total="manager"]'), 'locking fixes the final score').toContainText('60%');
  await expect(bp.locator('[data-appraisal-actions]'), 'a locked appraisal offers nothing').toHaveCount(0);
  await expect(bp.locator('[data-appraisal-locked]')).toContainText('Nothing can be scored after locking.');
  await expect(bp.locator('[data-signed="evaluator"]')).toContainText(`Made-up sign-off ${tag}`);

  // ------------------------------------------------------------------ the HR file
  await bp.goto(`/appraisal/scoring?cycle=${cycle}`);
  await hydrated(bp);
  const [file] = await Promise.all([bp.waitForEvent('download'), bp.locator('[data-appraisal-export]').click()]);
  const csv = await readFile((await file.path())!, 'utf8');
  expect(csv, 'the HR file has the locked appraisal’s row').toContain(owner.name);
  expect(csv.split('\r\n')[0], 'with a column for each section').toContain('Made-up section %');
  expect(csv).toContain(',60,Made-up Low,');
  await b.close();

  // ------------------------------------------------------------------ a colleague is refused
  const c = await browser.newContext({ viewport: DESK });
  const cp = await c.newPage();
  await signIn(cp, mate.email, '/my-day');
  await hydrated(cp);
  await cp.goto(url);
  await hydrated(cp);
  await expect(cp.getByText('You do not have access to this appraisal'), 'a colleague is refused').toBeVisible();
  await expect(cp.locator('[data-appraisal-tree]')).toHaveCount(0);
  await cp.goto(`/appraisal/scoring?cycle=${cycle}`);
  await hydrated(cp);
  await expect(
    cp.locator('[data-appraisal-row], [data-appraisal-card]'),
    'and their list does not carry it',
  ).toHaveCount(0);
  await c.close();
});
