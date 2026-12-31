/**
 * Tracker row 182 (V891, V892) — the steps of an appraisal, by clicks. An admin opens a cycle's steps under Appraisal,
 * Set-up, renames one in both languages with a due date, is stopped in words on an empty name, hides Draft and
 * Acknowledged, takes one back with Undo and hides it again; the steps the scores need offer no Hide. The appraisal then
 * starts at the renamed step, its page and the list say the new names and the date, hidden steps are not drawn, and the
 * evaluator locks from calibration. Once somebody is started only the date is offered; once one is locked, nothing.
 * Both languages at a phone's width. It runs alone: a new cycle takes the names of the latest one, so it puts them back.
 * Every name is made up (rule 7). Sabotage: tests/sabotage/appraisal-steps-by-clicks-e2e.mjs.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { PHONE, sideways } from './support/landing-34';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
const DESK = { width: 1440, height: 900 };
async function ok(ctx: BrowserContext, fn: string, args: Record<string, unknown>) {
  const r = await callAs(ctx, fn, args);
  expect(r.status, `${fn}: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body as Record<string, unknown>;
}

test('an admin renames, dates and hides the steps of an appraisal by clicks', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  const boss = await makePerson();
  const owner = await makePerson();
  const tag = owner.id.slice(0, 8);
  await sql(`update core.person set manager_id = $2 where id = $1`, [owner.id, boss.id]);
  await page.setViewportSize(DESK);
  await signIn(page, admin.email, '/my-day');
  await hydrated(page);
  const a = page.context();
  const tpl = (await ok(a, 'appraisal_template_save', { p_id: null, p_name: `Made-up template ${tag}` })).id as string;
  const node = (values: Record<string, unknown>) =>
    ok(a, 'appraisal_template_node_save', { p_template: tpl, p_id: null, p_values: values });
  await node({ kind: 'section', code: 'S1', title_en: 'Made-up section', title_ar: 'قسم مختلق', weight: 100 });
  await node({
    kind: 'item',
    parent: 'S1',
    code: 'A',
    title_en: 'Made-up deals',
    title_ar: 'صفقات مختلقة',
    weight: 100,
    target: 100,
  });
  const name = `Made-up ${tag}`;
  const cycle = (
    await ok(a, 'appraisal_cycle_open', {
      p_template: tpl,
      p_name: name,
      p_starts: '2026-04-01',
      p_ends: '2027-03-31',
    })
  ).id as string;
  try {
    // ---------------------------------------------------------------- the steps of the cycle, under Set-up
    const card = page.locator(`[data-setup-cycle="${name}"]`);
    const step = (key: string) => card.locator(`[data-setup-step="${key}"]`);
    const openSteps = async () => {
      await page.goto('/appraisal/setup?part=cycles');
      await hydrated(page);
      await card.locator('[data-setup-act="steps"]').click();
      await expect(card.locator('[data-setup-step]')).toHaveCount(6);
    };
    await openSteps();
    await expect(card.locator('[data-setup-step-name]'), 'a new cycle has the steps as they start').toHaveText([
      'Draft',
      'Self',
      'Manager review',
      'Calibration',
      'Acknowledged',
      'Locked',
    ]);
    for (const key of ['self', 'manager_review', 'calibration', 'locked'])
      await expect(
        step(key).locator('[data-setup-act="hide-step"]'),
        `${key} carries the scores and offers no Hide`,
      ).toHaveCount(0);

    await step('self').locator('[data-setup-act="edit-step"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name in English').fill(' ');
    await dialog.locator('[data-setup-save="step"]').click();
    await expect(
      dialog.getByText('A name of 40 characters at most'),
      'an empty name is refused in words',
    ).toBeVisible();
    await dialog.getByLabel('Name in English').fill('Made-up own view');
    await dialog.getByLabel('Name in Arabic').fill('رأي مختلق');
    await dialog.locator('[data-setup-step-day]').fill('15 Jan 2027');
    await dialog.locator('[data-setup-step-day]').press('Tab');
    await dialog.locator('[data-setup-save="step"]').click();
    await expect(step('self').locator('[data-setup-step-name]'), 'the step has its new name').toHaveText(
      'Made-up own view',
    );
    await expect(step('self').locator('[data-setup-step-due]'), 'and its date').toHaveText('15 Jan 2027');

    await step('acknowledged').locator('[data-setup-act="hide-step"]').click();
    await expect(step('acknowledged').locator('[data-setup-step-hidden]')).toBeVisible();
    await step('draft').locator('[data-setup-act="hide-step"]').click();
    await expect(step('draft').locator('[data-setup-step-hidden]'), 'a hidden step is marked').toBeVisible();
    // the newest message is the one in front; the ones behind it move and go
    await page
      .locator('[data-sonner-toast][data-front="true"]')
      .getByRole('button', { name: 'Undo', exact: true })
      .click();
    await expect(step('draft').locator('[data-setup-step-hidden]'), 'Undo shows it again').toHaveCount(0);
    await step('draft').locator('[data-setup-act="hide-step"]').click();
    await expect(step('draft').locator('[data-setup-step-hidden]')).toBeVisible();
    await page.setViewportSize(PHONE);
    await openSteps();
    expect(await sideways(page), 'the steps do not scroll sideways at 375 px').toBeLessThanOrEqual(0);
    await page.setViewportSize(DESK);

    // ---------------------------------------------------------------- the appraisal goes by them
    const b = await browser.newContext({ viewport: DESK });
    const bp = await b.newPage();
    await signIn(bp, boss.email, '/my-day');
    await hydrated(bp);
    const id = (await ok(b, 'appraisal_start', { p_cycle: cycle, p_person: owner.id })).id as string;
    await bp.goto(`/appraisal/scoring?cycle=${cycle}`);
    await hydrated(bp);
    await expect(bp.locator('[data-appraisal-only]'), 'the list filters by the steps shown').toHaveText([
      /^All/,
      /^Made-up own view/,
      /^Manager review/,
      /^Calibration/,
      /^Locked/,
    ]);
    await expect(bp.locator(`[data-appraisal-row="${id}"] [data-appraisal-step-chip]`)).toHaveText('Made-up own view');

    const o = await browser.newContext({ viewport: DESK });
    const op = await o.newPage();
    await signIn(op, owner.email, '/my-day');
    await hydrated(op);
    await op.goto(`/appraisal/${id}`);
    await hydrated(op);
    await expect(op.locator('[data-appraisal-step]'), 'a hidden step is not drawn').toHaveCount(4);
    const now = op.locator('[data-appraisal-step][aria-current="step"]');
    await expect(now, 'the page names the step as the admin did, with its date').toContainText('Made-up own view');
    await expect(now.locator('[data-appraisal-step-due]')).toHaveText('Due 15 Jan 2027');
    await op.locator('[data-appraisal-side="self"] input').first().fill('90');
    await op.locator('[data-appraisal-save]').click();
    await op.locator('[data-appraisal-next="manager_review"]').click();
    await op
      .getByRole('alertdialog')
      .getByRole('button', { name: /^Send to/ })
      .click();
    await expect(now).toHaveAttribute('data-appraisal-step', 'manager_review');

    await bp.goto(`/appraisal/${id}`);
    await hydrated(bp);
    await bp.locator('[data-appraisal-side="manager"] input').first().fill('80');
    await bp.locator('[data-appraisal-save]').click();
    await bp.locator('[data-appraisal-next="calibration"]').click();
    await bp.getByRole('alertdialog').getByRole('button', { name: 'Move to Calibration' }).click();
    await expect(bp.locator('[data-appraisal-lock]'), 'with Acknowledged hidden the lock comes next').toBeVisible();
    await op.reload();
    await hydrated(op);
    await expect(op.locator('[data-appraisal-side="manager"]').first()).toContainText('80');
    await expect(op.locator('[data-appraisal-acknowledge]'), 'the person is not asked to acknowledge').toHaveCount(0);

    // ---------------------------------------------------------------- started: only the date; locked: nothing
    await openSteps();
    await expect(card.locator('[data-setup-steps-kept="started"]')).toBeVisible();
    await expect(card.locator('[data-setup-act="show-step"], [data-setup-act="hide-step"]')).toHaveCount(0);
    await step('locked').locator('[data-setup-act="edit-step"]').click();
    await expect(dialog.getByLabel('Name in English'), 'a started cycle keeps its names').toHaveCount(0);
    await dialog.locator('[data-setup-step-day]').fill('1 Mar 2027');
    await dialog.locator('[data-setup-step-day]').press('Tab');
    await dialog.locator('[data-setup-save="step"]').click();
    await expect(step('locked').locator('[data-setup-step-due]')).toHaveText('1 Mar 2027');
    await bp.locator('[data-appraisal-lock]').click();
    await bp.locator('[data-appraisal-confirm="lock"]').click();
    await expect(bp.locator('[data-appraisal-locked]')).toBeVisible();
    await openSteps();
    await expect(card.locator('[data-setup-steps-kept="locked"]')).toBeVisible();
    await expect(card.locator('[data-setup-act="edit-step"]'), 'a locked cycle changes no step').toHaveCount(0);

    // ---------------------------------------------------------------- the log says the step's new name
    await op.goto('/appraisal');
    await page.goto('/activity');
    await hydrated(page);
    await expect(page.getByText('Made-up own view → Manager review').first(), 'Activity names it too').toBeVisible();
    await op.setViewportSize(PHONE);
    await op.goto(`/appraisal/${id}`);
    await hydrated(op);
    expect(await sideways(op), 'one appraisal does not scroll sideways at 375 px').toBeLessThanOrEqual(0);
    await b.close();
    await o.close();
  } finally {
    // by the database's owner: the steps of a cycle with a locked appraisal are refused to everybody else
    await sql(
      `do $$ begin
         alter table appraisal.cycle_step disable trigger user;
         delete from appraisal.cycle_step where cycle_id = '${cycle}';
         alter table appraisal.cycle_step enable trigger user;
       end $$`,
    );
  }
});
