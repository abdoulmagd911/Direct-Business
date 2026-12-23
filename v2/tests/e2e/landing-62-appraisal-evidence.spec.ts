/**
 * Landing 62 — the appraisal, first version (the owner's yes, 15 Dec 2026; V666, V68, V96). A member who logged two
 * achievements today — one with evidence, one without — opens Appraisal and reads this cycle's evidence: the one with
 * evidence counts, the other says it is not counted; their direct manager opens the same person's page and reads it;
 * a colleague who is not their manager is refused under the page's name; nothing scrolls sideways at 375 px.
 * Every value is made up (rule 7).
 * Sabotage: tests/sabotage/landing-62-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { PHONE, sideways } from './support/landing-34';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));

/** A department's plan for this Riyadh year, with the starting categories — opened once, whichever spec comes first. */
async function planFor(department: string) {
  await sql(
    `insert into core.department (code, name_en, name_ar) values ($1, initcap($1), 'قسم ' || $1) on conflict (code) do nothing`,
    [department],
  );
  await sql(
    `do $$
     declare
       d uuid := (select id from core.department where code = '${department}');
       y int := extract(year from now() at time zone 'Asia/Riyadh')::int;
       p uuid;
     begin
       if perf.plan_of(d, y) is null then
         begin
           insert into perf.plan (department_id, year, name) values (d, y, 'Made-up plan ' || y) returning id into p;
           perform perf.categories_seed(p);
         exception when unique_violation then null;
         end;
       end if;
     end $$`,
  );
}

test.beforeAll(async () => {
  await planFor('commercial');
});

test('a member reads their evidence for the cycle, their manager reads it too, and a colleague is refused', async ({
  page,
  browser,
}) => {
  const owner = await makePerson();
  const boss = await makePerson();
  const mate = await makePerson();
  const tag = owner.id.slice(0, 8);
  await sql(`update core.person set manager_id = $2 where id = $1`, [owner.id, boss.id]);
  const [row] = await sql<{ today: string }>(`select (now() at time zone 'Asia/Riyadh')::date::text as today`);
  const today = row!.today;

  await signIn(page, owner.email, '/my-day');
  await hydrated(page);
  const ctx = page.context();
  const withEvidence = await callAs(ctx, 'achievement_log', {
    p_values: { category: 'PROBLEM', title: `Made-up fix with evidence ${tag}`, happened_on: today },
    p_refs: [{ system: 'booking', value: `MADE-UP-${tag}` }],
  });
  expect(withEvidence.status, JSON.stringify(withEvidence.body)).toBe(200);
  const without = await callAs(ctx, 'achievement_log', {
    p_values: { category: 'PROBLEM', title: `Made-up fix with no evidence ${tag}`, happened_on: today },
  });
  expect(without.status, JSON.stringify(without.body)).toBe(200);

  // ------------------------------------------------------------------ the member's own page
  await page.goto('/appraisal');
  await hydrated(page);
  await expect(page.locator('[data-appraisal-cycle]'), 'the page names the cycle').toContainText('-');
  await expect(page.locator('[data-appraisal-stat="counted"]')).toContainText('1');
  await expect(page.locator('[data-appraisal-stat="no_evidence"]')).toContainText('1');
  const flagged = page.locator('[data-appraisal-row][data-counted="false"]');
  await expect(flagged, 'an achievement with no evidence says it is not counted').toContainText(
    'Not counted: no evidence',
  );
  await expect(flagged).toContainText(`Made-up fix with no evidence ${tag}`);
  await expect(page.locator('[data-appraisal-row][data-counted="true"]')).toContainText(
    `Made-up fix with evidence ${tag}`,
  );

  // ------------------------------------------------------------------ at a phone's width
  await page.setViewportSize(PHONE);
  await page.reload();
  await hydrated(page);
  expect(await sideways(page), 'nothing scrolls sideways at 375 px').toBeLessThanOrEqual(0);

  // ------------------------------------------------------------------ the direct manager reads it
  const b = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const bp = await b.newPage();
  await signIn(bp, boss.email, '/my-day');
  await hydrated(bp);
  await bp.goto(`/appraisal?person=${owner.id}`);
  await hydrated(bp);
  await expect(
    bp.locator('[data-appraisal-stat="counted"]'),
    'the direct manager reads the report’s evidence',
  ).toContainText('1');
  await expect(
    bp.locator('[data-appraisal-people]'),
    'and may choose between themselves and their report',
  ).toBeVisible();
  await b.close();

  // ------------------------------------------------------------------ a colleague is refused
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const cp = await c.newPage();
  await signIn(cp, mate.email, '/my-day');
  await hydrated(cp);
  await cp.goto(`/appraisal?person=${owner.id}`);
  await hydrated(cp);
  await expect(
    cp.getByText("You do not have access to this person's appraisal"),
    'a colleague is refused',
  ).toBeVisible();
  await expect(cp.locator('[data-appraisal-achievements]')).toHaveCount(0);
  await c.close();
});

test('an admin makes a category personal from the plan screen, and its achievements show under its appraisal section', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const admin = await makePerson({ admin: true });
  const owner = await makePerson();
  const tag = owner.id.slice(0, 8);
  const code = `PERS${tag.toUpperCase()}`;
  const section = `SEC-${tag.toUpperCase()}`;
  const [plan] = await sql<{ id: string }>(
    `select p.id from perf.plan p join core.department d on d.id = p.department_id
     where d.code = 'commercial' and p.year = extract(year from now() at time zone 'Asia/Riyadh')::int and p.deleted_at is null`,
  );

  // ------------------------------------------------------------------ the admin adds a personal category
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, admin.email, `/settings/performance/${plan!.id}`);
  await hydrated(page);
  await page.locator('[data-category-add]').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Code').fill(code);
  await dialog.getByLabel('Name', { exact: true }).fill(`Made-up personal ${tag}`);
  await dialog.getByLabel('Name (Arabic)').fill('فئة شخصية تجريبية');
  await dialog.getByRole('switch', { name: "Counts for the person's appraisal only" }).click();
  await dialog.getByLabel('Appraisal section').fill(section);
  await dialog.locator('[data-category-save]').click();
  await expect(page.locator(`[data-category-entry="${code}"]`), 'the category is added').toContainText(
    `Made-up personal ${tag}`,
  );

  // ------------------------------------------------------------------ the member logs one; their appraisal shows its section
  const o = await page
    .context()
    .browser()!
    .newContext({ viewport: { width: 1440, height: 900 } });
  const op = await o.newPage();
  await signIn(op, owner.email, '/my-day');
  await hydrated(op);
  const [row] = await sql<{ today: string }>(`select (now() at time zone 'Asia/Riyadh')::date::text as today`);
  const made = await callAs(o, 'achievement_log', {
    p_values: { category: code, title: `Made-up personal credit ${tag}`, happened_on: row!.today },
    p_refs: [{ system: 'booking', value: `MADE-UP-${tag}` }],
  });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  await op.goto('/appraisal');
  await hydrated(op);
  await expect(
    op.locator(`[data-appraisal-section="${section}"]`),
    'a personal category’s achievement shows under its appraisal section',
  ).toContainText(`Made-up personal credit ${tag}`);
  await o.close();
});
