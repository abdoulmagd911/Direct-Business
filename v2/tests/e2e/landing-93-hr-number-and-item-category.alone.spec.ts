/**
 * Landing 93 — two gaps of the appraisal, by clicks (V750 to V753). An admin types a person's HR number on their
 * record, is refused, in words, a number somebody else has, and finds the person by it in Settings. An appraisal item is
 * tied to an achievement category in the set-up; the appraisal shows how many of the person's achievements count in it,
 * with the way to them. Once the appraisal is locked the cycle offers neither Edit nor the corporate figure, and the
 * HR file starts with the HR number and says how many people have none. Read on a phone and in Arabic too. Every
 * name and number is made up (rule 7). Sabotage: tests/sabotage/landing-93.mjs.
 */
import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { ensureAchievementPlan } from './support/achievement-plan';
import { PHONE, sideways } from './support/landing-34';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
const DESK = { width: 1440, height: 900 };
const SHOTS = process.env.L93_SHOTS;

async function ok(ctx: BrowserContext, fn: string, args: Record<string, unknown>) {
  const r = await callAs(ctx, fn, args);
  expect(r.status, `${fn}: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body as Record<string, unknown>;
}

test('an HR number and a tied item go from the set-up to the HR file', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const admin = await makePerson({ admin: true });
  const boss = await makePerson();
  const owner = await makePerson();
  const other = await makePerson();
  const tag = owner.id.slice(0, 8);
  const number = `HR-${tag}`;
  await sql(`update core.person set manager_id = $2 where id = any($1::uuid[])`, [[owner.id, other.id], boss.id]);
  await sql(`update core.person set hr_number = $2 where id = $1`, [boss.id, `B-${tag}`]);
  const dialog = () => page.getByRole('dialog');
  const go = async (p: Page, url: string) => {
    await p.goto(url);
    await hydrated(p);
  };
  const look = async (p: Page, name: string) => {
    expect(await sideways(p), `${name} does not scroll sideways`).toBeLessThanOrEqual(0);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` });
  };

  // ------------------------------------------------------------------ the HR number, on the person's record
  await page.setViewportSize(DESK);
  await signIn(page, admin.email, '/my-day');
  await hydrated(page);
  await go(page, `/people/${owner.id}`);
  await page.locator('[data-person-edit]').click();
  await dialog().getByLabel('HR number').fill(`b-${tag}`);
  await dialog().getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText(`${boss.name} already has this HR number`),
    'a number twice is refused by name',
  ).toBeVisible();
  await dialog().getByLabel('HR number').fill(number);
  await look(page, 'person-edit-desk');
  await dialog().getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-person-hr-number]').first(), 'the record shows it').toHaveText(number);
  await look(page, 'person-desk');
  await go(page, '/settings/org?tab=people');
  await page.locator('[data-people-filter]').locator('visible=true').first().fill(number.toLowerCase());
  await expect(page.locator('[data-person-row]'), 'and it finds them').toHaveCount(1);
  await expect(page.locator(`[data-person-row="${owner.id}"]`)).toBeVisible();

  // ------------------------------------------------------------------ the tie, in the set-up
  const a = page.context();
  await ensureAchievementPlan();
  await ok(a, 'appraisal_grade_bands_save', { p_bands: [{ from_pct: 0, to_pct: 100, label: 'Made-up Good' }] });
  const tplName = `Made-up template ${tag}`;
  const tpl = (await ok(a, 'appraisal_template_add', { p_name: tplName, p_with_sections: false })).id as string;
  const add = (values: Record<string, unknown>) =>
    ok(a, 'appraisal_template_node_save', { p_template: tpl, p_id: null, p_values: values });
  await add({ kind: 'section', code: 'S', title_en: 'Made-up section', title_ar: 'قسم مختلق', weight: 100 });
  const item = { kind: 'item', parent: 'S', target: 4, weight: 50 };
  await add({ ...item, code: 'A', title_en: 'Made-up deals', title_ar: 'صفقات مختلقة' });
  await add({ ...item, code: 'C', title_en: 'Made-up company', title_ar: 'شركة مختلقة', source: 'corporate' });
  await go(page, '/appraisal/setup?part=templates');
  if ((await page.locator(`[data-setup-pick="${tplName}"]`).count()) > 0)
    await page.locator(`[data-setup-pick="${tplName}"]`).click();
  const inTpl = page.locator(`[data-setup-template="${tplName}"] [data-setup-node="A"]`);
  await inTpl.locator('[data-setup-act="edit"]').click();
  await dialog().getByLabel('Counts achievements in').click();
  const [cat] = await sql<{ code: string; name_en: string; name_ar: string }>(
    `select code, name_en, name_ar from appraisal.categories() where code = 'PROBLEM'`,
  );
  await page.getByRole('option', { name: cat!.name_en, exact: true }).click();
  await look(page, 'item-edit-desk');
  await dialog().locator('[data-setup-save="node"]').click();
  await expect(inTpl.locator('[data-setup-category="PROBLEM"]'), 'the item names its category').toContainText(
    cat!.name_en,
  );

  const [year] = await sql<{ y: number; today: string }>(
    `select case when extract(month from d) >= 4 then extract(year from d) else extract(year from d) - 1 end::int as y,
            to_char(d, 'YYYY-MM-DD') as today from (select (now() at time zone 'Asia/Riyadh')::date as d) t`,
  );
  const cycleName = `Made-up ${tag}`;
  const starts = `${year!.y}-04-01`;
  const cycle = (
    await ok(a, 'appraisal_cycle_open', {
      p_template: tpl,
      p_name: cycleName,
      p_starts: starts,
      p_ends: `${year!.y + 1}-03-31`,
    })
  ).id as string;
  await go(page, '/appraisal/setup?part=cycles');
  const cy = page.locator(`[data-setup-cycle="${cycleName}"]`);
  await cy.locator('[data-setup-act="items"]').click();
  await expect(cy.locator('[data-setup-category="PROBLEM"]'), 'the cycle keeps the tie').toBeVisible();
  await expect(cy.locator('[data-setup-node="A"] [data-setup-act="edit"]')).toBeVisible();
  await cy.locator('[data-setup-node="C"] [data-setup-act="corporate"]').click();
  await dialog().getByRole('textbox').fill('4');
  await dialog().getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog()).toHaveCount(0);

  // ------------------------------------------------------------------ the count, on the appraisal
  const o = await browser.newContext({ viewport: DESK });
  const op = await o.newPage();
  await signIn(op, owner.email, '/my-day');
  await hydrated(op);
  const log = (title: string, refs: unknown[]) =>
    ok(o, 'achievement_log', { p_values: { category: 'PROBLEM', title, happened_on: year!.today }, p_refs: refs });
  await log(`Made-up win ${tag}`, [{ system: 'booking', value: `MADE-UP-${tag}` }]);
  await log(`Made-up claim ${tag}`, []);
  const b = await browser.newContext({ viewport: DESK, acceptDownloads: true });
  const bp = await b.newPage();
  await signIn(bp, boss.email, '/my-day');
  await hydrated(bp);
  const people = [owner, other];
  const ids: string[] = [];
  for (const p of people) ids.push((await ok(b, 'appraisal_start', { p_cycle: cycle, p_person: p.id })).id as string);
  await go(bp, `/appraisal/${ids[0]}`);
  const counted = bp.locator('[data-appraisal-counted="PROBLEM"]');
  await expect(counted, 'only the one with evidence counts').toContainText('1 counted');
  await look(bp, 'appraisal-desk');
  await bp.setViewportSize(PHONE);
  await look(bp, 'appraisal-phone');
  await bp.setViewportSize(DESK);
  await counted.getByRole('link').click();
  await bp.waitForURL(/person=.*#category-PROBLEM$/);
  await expect(bp.locator('#category-PROBLEM'), 'the link lands on them').toContainText(`Made-up win ${tag}`);

  // ------------------------------------------------------------------ locked: the cycle is shut, the file has the number
  const c = await browser.newContext({ viewport: DESK });
  const cp = await c.newPage();
  await signIn(cp, other.email, '/my-day');
  const of = { [ids[0]!]: o, [ids[1]!]: c };
  for (const id of ids) {
    const v = async () => (await ok(b, 'appraisal_get', { p_id: id })).version as number;
    const step = async (ctx: BrowserContext, s: string) =>
      ok(ctx, 'appraisal_step_to', { p_id: id, p_step: s, p_version: await v() });
    await step(b, 'self');
    await step(of[id]!, 'manager_review');
    const nodes = await sql<{ id: string }>(`select id from appraisal.cycle_node where cycle_id = $1 and code = 'A'`, [
      cycle,
    ]);
    await ok(b, 'appraisal_score_set', { p_id: id, p_node: nodes[0]!.id, p_values: { manager_value: 4 } });
    await step(b, 'calibration');
    await ok(of[id]!, 'appraisal_acknowledge', { p_id: id, p_comment: 'Made up', p_version: await v() });
    await ok(b, 'appraisal_lock', { p_id: id, p_comment: 'Made up', p_version: await v() });
  }
  await go(bp, `/appraisal/scoring?cycle=${cycle}`);
  const [file] = await Promise.all([bp.waitForEvent('download'), bp.locator('[data-appraisal-export]').click()]);
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv, 'the HR file starts with the HR number').toMatch(/^\uFEFF?HR number,Name,/);
  expect(csv).toContain(`${number},${owner.name},`);
  await expect(bp.locator('[data-hr-missing="1"]'), 'and says who is without one').toContainText(
    '1 person in the file',
  );
  await look(bp, 'hr-file-desk');
  await go(page, '/appraisal/setup?part=cycles');
  await cy.locator('[data-setup-act="items"]').click();
  await expect(cy.locator('[data-setup-node="A"]')).toBeVisible();
  await expect(cy.locator('[data-setup-node] [data-setup-act="edit"]'), 'a locked cycle offers no edit').toHaveCount(0);
  await expect(cy.locator('[data-setup-act="corporate"]'), 'nor its corporate figure').toHaveCount(0);
  await cy.locator('[data-setup-act="edit-cycle"]').click();
  await expect(dialog().getByRole('combobox'), 'whether it takes new appraisals may still change').toHaveCount(1);
  await expect(dialog().getByRole('textbox'), 'its name, dates and pass mark may not').toHaveCount(0);
  await look(page, 'cycle-edit-locked-desk');
  await dialog().getByRole('combobox').click();
  await page.getByRole('option', { name: 'Closed to new appraisals' }).click();
  await dialog().locator('[data-setup-save="cycle"]').click();
  await expect(cy.locator('[data-setup-status="locked"]'), 'and it is saved').toBeVisible();

  // ------------------------------------------------------------------ a phone, and Arabic
  await withArabicOn(admin.id, 'Landing 93', async () => {
    await readsArabic(admin.id);
    await go(page, `/people/${owner.id}`);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await look(page, 'person-desk-ar');
    await page.setViewportSize(PHONE);
    await go(page, `/people/${owner.id}`);
    await page.locator('[data-person-edit]').locator('visible=true').first().click();
    await expect(dialog().getByLabel('الرقم الوظيفي')).toHaveValue(number);
    await dialog().getByLabel('الرقم الوظيفي').scrollIntoViewIfNeeded();
    await look(page, 'person-edit-phone-ar');
    await go(page, '/appraisal/setup?part=templates');
    if ((await page.locator(`[data-setup-pick="${tplName}"]`).count()) > 0)
      await page.locator(`[data-setup-pick="${tplName}"]`).click();
    await expect(inTpl.locator('[data-setup-category]')).toContainText(cat!.name_ar);
    await inTpl.scrollIntoViewIfNeeded();
    await look(page, 'setup-phone-ar');
    await inTpl.locator('[data-setup-act="edit"]').click();
    await expect(dialog().getByLabel('يحتسب الإنجازات في')).toBeVisible();
    await dialog().getByLabel('يحتسب الإنجازات في').scrollIntoViewIfNeeded();
    await look(page, 'item-edit-phone-ar');
    await go(page, `/appraisal/${ids[0]}`);
    await expect(page.locator('[data-appraisal-counted]')).toContainText('إنجاز واحد محتسب');
    await page.locator('[data-appraisal-counted]').scrollIntoViewIfNeeded();
    await look(page, 'appraisal-phone-ar');
  });
  await b.close();
  await c.close();
  await o.close();
});
