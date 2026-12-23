/**
 * Landing 75 (V673) — the Career view in the browser (boards 25 and 26), against a made-up department of its own. A
 * member opens it from Achievements and reads their two cycles, the newest first: this year's with its step and no
 * figure, last year's with its locked result, grade and achievements; the company KPIs of either cycle; and their
 * strength points, one with its achievement. On a phone it reads as one column and nothing scrolls sideways. Their
 * manager opens it by choosing them; a colleague with the address is refused. An admin renames a block and hides
 * another by clicks, for that one department. Every value is made up.
 * With L75_SHOTS set to a folder, each view is saved there as a picture (for the builder's own look; nothing reads it).
 * Sabotage: tests/sabotage/landing-75-e2e.mjs.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { hydrated, personAs, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { seedCareer } from './support/landing-75';
import { sql } from './support/stack';

const SHOTS = process.env.L75_SHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

test('the Career view: the person, their manager, a colleague refused, and what an admin changes by clicks', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize(DESKTOP);
  const seed = await seedCareer(page, browser);
  try {
    // ------------------------------------------------------------------ the member, from Achievements
    const m = await signedInAs(browser, seed.member, '/kpis/achievements');
    const mp = m.page;
    await mp.setViewportSize(DESKTOP);
    await hydrated(mp);
    await mp.locator('[data-achievements-career]').click();
    await expect(mp).toHaveURL(/\/kpis\/career$/);
    await hydrated(mp);
    const cycles = mp.locator('[data-career-cycle]');
    await expect(cycles).toHaveCount(2);
    await expect(cycles.first(), 'the newest cycle first').toHaveAttribute('data-career-cycle', seed.current);
    await expect(cycles.first()).toContainText('No result yet');
    await expect(cycles.first().locator('[data-career-pct]'), 'no figure before a result').toHaveCount(0);
    await expect(cycles.last().locator('[data-career-pct]')).toHaveText('77.5%');
    await expect(cycles.last().locator('[data-career-counted]')).toHaveText('1');
    const kpi = mp.locator('[data-career-kpi]');
    await expect(kpi, 'only the company’s own item').toHaveCount(1);
    await expect(kpi.locator('[data-career-actual]')).toHaveText('—');
    await mp.getByRole('tab', { name: seed.last }).click();
    await expect(kpi.locator('[data-career-actual]')).toHaveText('5,400,000 SAR');
    await expect(kpi.locator('[data-career-pct]')).toHaveText('90%');
    const strong = mp.locator('[data-career-strength]');
    await expect(strong, 'the two items from 80 %, not the one below and not the company’s').toHaveCount(2);
    await expect(strong.first()).toContainText('Made-up partners won');
    await expect(strong.first()).toContainText(seed.title);
    await expect(strong.last()).toContainText('Rated 4 of 5 by the manager');
    await expect(mp.locator('[data-career-people]'), 'a member has nobody else to choose').toHaveCount(0);
    await expect(mp.locator('[data-career-edit]')).toHaveCount(0);
    expect(await sideways(mp), 'nothing scrolls sideways at 1440 px').toBeLessThanOrEqual(0);
    await shot(mp, 'member-1440');

    await mp.setViewportSize(PHONE);
    await mp.goto('/kpis/career');
    await hydrated(mp);
    await expect(strong.first()).toBeVisible();
    const short = await mp
      .locator('main')
      .locator('a:visible, button:visible')
      .evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.outerHTML));
    expect(short, 'every tap target on the page is at least 44 px high').toEqual([]);
    expect(await sideways(mp), 'nothing scrolls sideways at 375 px').toBeLessThanOrEqual(0);
    await shot(mp, 'member-375');
    await mp.goto('/kpis/achievements');
    await hydrated(mp);
    expect(await sideways(mp), 'the button fits the Achievements header on a phone').toBeLessThanOrEqual(0);
    await shot(mp, 'achievements-375');
    await mp.goto('/kpis/career');
    await cycles.last().locator('[data-career-view-them]').click();
    await expect(mp, 'the achievements of that cycle').toHaveURL(
      new RegExp(`/appraisal\\?cycle=${seed.lastStart}&person=${seed.member.id}$`),
    );

    // ------------------------------------------------------------------ their manager chooses them; a colleague cannot
    const [name] = await sql<{ full_name_en: string }>(`select full_name_en from core.person where id = $1`, [
      seed.member.id,
    ]);
    const boss = await signedInAs(browser, seed.manager, '/kpis/career');
    await hydrated(boss.page);
    await boss.page.locator('[data-career-people]').getByRole('combobox').click();
    await boss.page.getByRole('option', { name: name!.full_name_en }).click();
    await expect(boss.page).toHaveURL(new RegExp(`person=${seed.member.id}$`));
    await expect(boss.page.locator('[data-career-readers]')).toHaveText('This person, their manager and admins');
    await expect(boss.page.locator('[data-career-cycle]')).toHaveCount(2);
    await shot(boss.page, 'manager-1440');
    await boss.context.close();

    const colleague = await signedInAs(browser, await personAs('manager'), `/kpis/career?person=${seed.member.id}`);
    await expect(colleague.page.locator('[data-state="no-access"]')).toBeVisible();
    await expect(colleague.page.locator('[data-career-view]')).toHaveCount(0);
    await expect(colleague.page.locator('main'), 'no name is given away').not.toContainText(name!.full_name_en);
    await colleague.context.close();

    // ------------------------------------------------------------------ an admin changes it, for this department only
    await page.goto(`/kpis/career?person=${seed.member.id}`);
    await hydrated(page);
    await shot(page, 'admin-1440');
    await page.locator('[data-career-edit]').click();
    await expect(page).toHaveURL(/\/settings\/performance/);
    await hydrated(page);
    await page.locator('[data-setting="career.view"] [data-setting-change]').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Department', { exact: true }).first().click();
    const [dept] = await sql<{ name_en: string }>(
      `select d.name_en from core.department d join core.person p on p.department_id = d.id where p.id = $1`,
      [seed.member.id],
    );
    await page.getByRole('option', { name: dept!.name_en }).click();
    const row = (i: number) => dialog.locator(`[data-setting-row="${i}"]`);
    await row(0).getByLabel('Name in English').fill('Made-up years');
    await row(1).getByRole('switch').click();
    await dialog.getByLabel('Reason').fill('Made up: this department only');
    await shot(page, 'admin-setting-1440');
    await dialog.locator('[data-setting-save]').click();
    await expect(dialog).toBeHidden();
    await mp.setViewportSize(DESKTOP);
    await mp.goto('/kpis/career');
    await expect(mp.getByRole('heading', { level: 2, name: 'Made-up years' })).toBeVisible();
    await expect(mp.locator('[data-career-block]'), 'a hidden block is gone').toHaveCount(2);
    await m.context.close();
  } finally {
    await seed.close();
  }
});
