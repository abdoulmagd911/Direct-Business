/**
 * Landing 77 — Edit projects (boards 36 and 39; V706, V707): an admin adds a list column with its choices, a status and
 * a page section, renames, hides and moves by clicks, uses them on a project, and takes them away again; what the app
 * needs has a lock. The Arabic pass reads the list and a project right to left. It runs alone: the list's set-up and
 * Arabic are one for everyone. Every value is made up. Sabotage: tests/sabotage/landing-77-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { hydrated, partner, teamFor } from './support/pipeline';
import { project, tasksIn } from './support/projects';
import { makePerson, signIn, sql } from './support/stack';

const form = (page: Page) => page.locator('[data-side-sheet="projects"]');
const rows = (page: Page, what: string) => form(page).locator(`[data-edit-rows="${what}"] [data-row]`);
const named = (page: Page, what: string, name: string) =>
  form(page).locator(`[data-edit-rows="${what}"] [data-row-name="${name}"]`);
const heads = (page: Page) => page.locator('[data-project-table] thead [data-sort]');
const save = async (page: Page) => {
  await form(page).locator('[data-layout-save]').click();
  await expect(form(page)).toHaveCount(0);
};
const shots = process.env.V2_SHOTS;
const shot = (page: Page, name: string) =>
  shots ? page.screenshot({ path: `${shots}/${name}.png`, animations: 'disabled' }) : Promise.resolve();

async function admin() {
  const me = await makePerson({ admin: true });
  await teamFor(me);
  return me;
}

// the set-up is everyone's, so a test that stops half-way puts back what it found
const PARTS = ['work.project_column', 'work.project_section'] as const;
type Kept = { id: string; shown: boolean; sort: number };
const found = new Map<string, Kept[]>();
test.beforeAll(async () => {
  for (const x of PARTS) found.set(x, await sql<Kept>(`select id, shown, sort from ${x} where deleted_at is null`));
});
test.afterEach(async () => {
  for (const x of PARTS) {
    const was = JSON.stringify(found.get(x));
    await sql(
      `update ${x} t set shown = w.shown, sort = w.sort
       from jsonb_to_recordset($1::jsonb) as w(id uuid, shown boolean, sort int)
       where t.id = w.id and (t.shown, t.sort) is distinct from (w.shown, w.sort)`,
      [was],
    );
    await sql(
      `update ${x} set deleted_at = now() where deleted_at is null
       and id not in (select w.id from jsonb_to_recordset($1::jsonb) as w(id uuid))`,
      [was],
    );
  }
});

test('Edit projects: a column, a status and a section by clicks, used on a project, then taken away', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const me = await admin();
  const tag = me.id.slice(0, 8);
  await signIn(page, me.email, '/my-day');
  await hydrated(page);
  const p = await project(page.context(), { name: `Guide ${tag}` });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/projects?owner=${me.id}`);
  await hydrated(page);
  await expect(heads(page)).toHaveText(['No.', 'Project', 'Partner', 'Responsible', 'Status', 'Dates', 'Progress']);

  // ------------------------------------------------------------------ added
  await page.locator('[data-edit-projects]').click();
  await expect(named(page, 'column', 'Project').locator('[data-held]'), 'what the app needs has a lock').toBeVisible();
  await form(page).locator('[data-add-row="status"]').click();
  await page.locator('[data-add-kind="active"]').click();
  await rows(page, 'status').last().getByRole('textbox').fill(`Rolling out ${tag}`);
  await form(page).locator('[data-add-row="column"]').click();
  await page.locator('[data-add-kind="list"]').click();
  await rows(page, 'column').last().getByRole('textbox').first().fill(`Area ${tag}`);
  await form(page).locator('[data-layout-save]').click();
  await expect(form(page).getByText('A list needs at least one choice'), 'a list asks for its choices').toBeVisible();
  await rows(page, 'column').last().locator('[data-options] button').last().click();
  await rows(page, 'column').last().getByRole('textbox').last().fill('North');
  await form(page).locator('[data-add-row="section"]').click();
  await rows(page, 'section').last().getByRole('textbox').fill(`Risks ${tag}`);
  await named(page, 'column', 'Partner').getByRole('switch').click();
  await shot(page, 'l77-edit-pc');
  await save(page);
  await expect(heads(page)).toHaveText(['No.', 'Project', 'Responsible', 'Status', 'Dates', 'Progress', `Area ${tag}`]);

  // ------------------------------------------------------------------ used
  await page.goto(`/projects/${p.number}`);
  await hydrated(page);
  await page.locator('[data-edit-project]').click();
  const sheet = page.locator('[data-side-sheet="project"]');
  await sheet.getByRole('button', { name: `Rolling out ${tag}` }).click();
  await sheet.getByLabel(`Area ${tag}`).click();
  await page.getByRole('option', { name: 'North' }).click();
  await sheet.getByLabel(`Risks ${tag}`).fill('The printer is late');
  await sheet.locator('[data-project-save]').click();
  await expect(page.locator('[data-part="progress"]')).toContainText(`Rolling out ${tag}`);
  const section = page.getByRole('region', { name: `Risks ${tag}` });
  await expect(section).toContainText('The printer is late');

  // ------------------------------------------------------------------ in order, by the up button; Arrange opens the sections
  await page.locator('[data-arrange]').click();
  await expect(form(page).locator('[data-edit-rows="section"]')).toBeInViewport();
  const people = named(page, 'section', 'People');
  await people.getByRole('button', { name: /up/i }).click();
  await save(page);
  const y = async (n: string) => (await page.locator(`[data-part="${n}"]`).boundingBox())!.y;
  await expect(page.locator('[data-part="people"]')).toBeVisible();
  expect(await y('people')).toBeLessThan((await page.locator('[data-record-files]').boundingBox())!.y);

  // ------------------------------------------------------------------ taken away: a status with a project stays
  await page.goto(`/projects?owner=${me.id}`);
  await hydrated(page);
  await page.locator('[data-edit-projects]').click();
  await expect(
    named(page, 'status', `Rolling out ${tag}`).locator('[data-held]'),
    'a status with projects has a lock',
  ).toBeVisible();
  await named(page, 'column', `Area ${tag}`)
    .getByRole('button', { name: /^Remove (Area|Risks|Rolling)/ })
    .click();
  await named(page, 'section', `Risks ${tag}`)
    .getByRole('button', { name: /^Remove (Area|Risks|Rolling)/ })
    .click();
  await named(page, 'column', 'Partner').getByRole('switch').click();
  await named(page, 'section', 'People').getByRole('button', { name: /down/i }).click();
  await save(page);
  await expect(heads(page)).toHaveText(['No.', 'Project', 'Partner', 'Responsible', 'Status', 'Dates', 'Progress']);
  await page.goto(`/projects/${p.number}`);
  await hydrated(page);
  await page.locator('[data-edit-project]').click();
  await page.locator('[data-side-sheet="project"] [data-status="active"]').click();
  await page.locator('[data-side-sheet="project"] [data-project-save]').click();
  await expect(page.locator('[data-part="progress"]')).toContainText('Active');
  await page.goto('/projects');
  await hydrated(page);
  await page.locator('[data-edit-projects]').click();
  await named(page, 'status', `Rolling out ${tag}`)
    .getByRole('button', { name: /^Remove (Area|Risks|Rolling)/ })
    .click();
  await save(page);
});

test('Arabic: the projects read right to left, on a PC and on a phone', async ({ page }) => {
  test.setTimeout(150_000);
  const me = await admin();
  const tag = me.id.slice(0, 8);
  await readsArabic(me.id);
  await withArabicOn(me.id, 'made up: Landing 77 in Arabic', async () => {
    await page.setViewportSize(DESKTOP);
    await signIn(page, me.email, '/my-day');
    await hydrated(page);
    const org = await partner(page.context(), `Made-up Partner ${tag}`, `شريك تجريبي ${tag}`);
    const p = await project(page.context(), { name: 'دليل الخدمات', work_type: 'client', partner_id: org });
    await tasksIn(page.context(), p, 'client', [{ title: 'مهمة أولى', done: true }, { title: 'مهمة ثانية' }]);
    await page.goto(`/projects?owner=${me.id}`);
    await hydrated(page);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('h1')).toHaveText('المشاريع');
    await expect(page.locator('[data-new-project]')).toHaveText('مشروع جديد');
    const row = page.locator(`[data-project-row="${p.number}"]`);
    await expect(row).toContainText(`شريك تجريبي ${tag}`);
    await expect(row).toContainText('1 من 2');
    const xs = await heads(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
    expect(xs[0]!, 'the first column is at the right').toBeGreaterThan(xs[1]!);
    await page.goto(`/projects/${p.number}`);
    await hydrated(page);
    await expect(page.locator('[data-part="tasks"] h2')).toHaveText('المهام');
    const x = async (n: string) => (await page.locator(`[data-part="${n}"]`).boundingBox())!.x;
    expect(await x('tasks'), 'the wide side is at the right').toBeGreaterThan(await x('people'));
    await shot(page, 'l77-ar-pc');
    await page.setViewportSize(PHONE);
    await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
    await page.goto(`/projects?owner=${me.id}`);
    await hydrated(page);
    await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, 'l77-ar-phone');
    await page.setViewportSize(DESKTOP);
  });
});
