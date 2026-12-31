/**
 * Landing 95 — past achievements pasted by clicks (tracker row 80; V780). From the Achievements list a manager opens
 * Add past work, picks the 2025 report, pastes made-up rows and sees which are ready and why the others are not: the
 * undated row takes the report's last day, a supplier is found by name as a partner is, a name nobody has leaves the
 * row for later. One request, one Undo; pasted again, the rows are "Saved before"; a row like an earlier achievement
 * is named. A member pastes their own only. On a phone an admin in no team opens the year's plan, picks one person
 * for the rows and saves, and the page reads in Arabic. Every name and number is made up (rule 7).
 * Sabotage: tests/sabotage/landing-95.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { personAs, PHONE, sideways } from './support/landing-34';
import { signIn, sql, type TestPerson } from './support/stack';

const DESK = { width: 1440, height: 900 };
const SHOTS = process.env.L95_SHOTS;
const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
const grid = (page: Page) => page.locator('[data-past-work-grid="achievements"]');
const summary = (page: Page) => grid(page).locator('[data-past-work-summary]');

async function look(page: Page, name: string) {
  expect(await sideways(page), `${name} does not scroll sideways`).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

/** The 2025 plan with its starting categories, for one department. */
async function plan2025(department: string) {
  await sql(
    `do $$
     declare p uuid;
     begin
       if perf.plan_of('${department}', 2025) is null then
         insert into perf.plan (department_id, year, name) values ('${department}', 2025, 'Made-up plan 2025')
         returning id into p;
         perform perf.categories_seed(p);
       end if;
     end $$`,
  );
}

const departmentOf = async (p: TestPerson) =>
  (await sql<{ d: string }>(`select department_id as d from core.person where id = $1`, [p.id]))[0]!.d;

async function inATeam(p: TestPerson) {
  await sql(
    `with t as (insert into core.team (department_id, code, name_en, name_ar)
                select department_id, 'l95_' || left(id::text, 8), 'Made-up desk', 'فريق مختلق' from core.person where id = $1
                returning id)
     update core.person set team_id = (select id from t) where id = $1`,
    [p.id],
  );
}

async function pickQ1(page: Page) {
  await grid(page).getByLabel('Source report').click();
  await page.getByRole('option', { name: 'Commercial quarterly' }).click();
  await grid(page).getByLabel('Which report').click();
  await page.getByRole('option', { name: 'Q1 2025' }).click();
  await expect(grid(page).getByLabel('Which report')).toContainText('Q1 2025');
}

test('a manager pastes the rows of a 2025 report, once', async ({ page }) => {
  test.setTimeout(240_000);
  const boss = await personAs('manager');
  await inATeam(boss);
  await plan2025(await departmentOf(boss));
  const tag = boss.id.slice(0, 8);
  const supplier = `Made Up Hotel ${tag}`;
  await sql(
    `with p as (insert into partner.partner (number, trade_name_en, created_by) values ($1, $2, $3) returning id)
     insert into partner.partner_side (partner_id, side, type_id, created_by)
     select p.id, 'supplier_partner', (select id from partner.side_type where side = 'supplier_partner' limit 1), $3 from p`,
    [`T-${tag}`, supplier, boss.id],
  );
  const saved = () =>
    sql<Record<string, string | null>>(
      `select a.title, a.happened_on::text as day, a.owner_id as owner, a.deal_value::text as value,
              a.source_kind || ' ' || a.source_period as source, p.trade_name_en as org, a.origin
       from perf.achievement a left join partner.partner p on p.id = a.partner_id
       where a.title like $1 and a.deleted_at is null order by a.title`,
      [`%${tag}`],
    );
  const calls: string[] = [];
  page.on('request', (r) => r.url().includes('/rpc/backfill_achievements') && calls.push(r.method()));

  await page.setViewportSize(DESK);
  await signIn(page, boss.email, '/kpis/achievements');
  await hydrated(page);
  await page.locator('[data-achievements-past]').click();
  await expect(page).toHaveURL(/\/kpis\/achievements\/past$/);
  await hydrated(page);
  await pickQ1(page);
  const sheet = [
    ['Title', 'Date', 'Category', 'Partner', 'Value (SAR)', 'Owner'],
    [`A made-up deal ${tag}`, '14/02/2025', 'Contract signed', supplier, '120,000', boss.name],
    [`B made-up award ${tag}`, '', 'Awards', '', '', `Nobody ${tag}`],
    [`C made-up saving ${tag}`, '20/03/2025', 'Made-up category', '', '', boss.name],
    [`D made-up saving ${tag}`, '21/03/2025', 'Cost savings', `Unknown Co ${tag}`, '', boss.name],
    [`E made-up saving ${tag}`, '22/03/2025', 'Cost savings', '', '500', boss.name],
  ];
  const paste = (rows: string[][]) =>
    grid(page)
      .locator('[data-past-work-paste]')
      .fill(rows.map((r) => r.join('\t')).join('\n'));
  await paste(sheet);
  await expect(summary(page), 'two rows are ready, three say why not').toContainText('2 rows ready · 3 refused');
  const line = (n: number) => grid(page).locator(`[data-line="${n}"]`);
  await expect(line(3), 'an undated row takes the last day of the report').toContainText('2025-03-31');
  await expect(line(4)).toContainText('Unknown category');
  await expect(line(5)).toContainText('Unknown partner');
  await expect(line(6)).toContainText('This category has no deal value');
  await look(page, 'past-achievements-desk');
  await grid(page).locator('[data-past-work-save]').click();
  const done = page.locator('[data-sonner-toast]', { hasText: '2 rows saved as past work' });
  await expect(done).toBeVisible();
  expect(calls, 'one paste is one request').toHaveLength(1);
  const source = 'commercial_quarterly 2025-Q1';
  expect(await saved(), 'the rows are saved with their report, day, value and person').toEqual([
    {
      title: `A made-up deal ${tag}`,
      day: '2025-02-14',
      owner: boss.id,
      value: '120000.00',
      source,
      org: supplier,
      origin: 'backfill',
    },
    {
      title: `B made-up award ${tag}`,
      day: '2025-03-31',
      owner: null,
      value: null,
      source,
      org: null,
      origin: 'backfill',
    },
  ]);

  // one Undo takes the paste back; pasted again it saves, and a third time nothing is left to save
  await done.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await saved()).length, { message: 'one Undo removes them all' }).toBe(0);
  await page.reload();
  await hydrated(page);
  await pickQ1(page);
  await paste(sheet.slice(0, 3));
  await expect(summary(page)).toContainText('2 rows ready · 0 refused');
  await grid(page).locator('[data-past-work-save]').click();
  await expect.poll(async () => (await saved()).length).toBe(2);
  await page.reload();
  await hydrated(page);
  await pickQ1(page);
  await paste(sheet.slice(0, 3));
  await expect(summary(page), 'the same rows again are saved before').toContainText('0 rows ready · 2 refused');
  await expect(line(2)).toContainText('Saved before');

  // a row like an earlier achievement of the same organisation is saved, and named
  await paste([sheet[0]!, [`A made-up deal again ${tag}`, '20/02/2025', 'Contract signed', supplier, '', boss.name]]);
  await grid(page).locator('[data-past-work-save]').click();
  await expect(page.locator('[data-past-repeats]'), 'the likely repeat is named').toContainText(
    `A made-up deal again ${tag}`,
  );
  await look(page, 'past-achievements-repeat-desk');

  // they are on the list, under Added later
  await page.goto('/kpis/achievements?backfilled=1');
  await expect(page.getByText(`B made-up award ${tag}`).first()).toBeVisible();
});

test('a member pastes their own only', async ({ page }) => {
  test.setTimeout(120_000);
  const member = await personAs('member');
  await inATeam(member);
  await plan2025(await departmentOf(member));
  const tag = member.id.slice(0, 8);
  await page.setViewportSize(DESK);
  await signIn(page, member.email, '/kpis/achievements/past');
  await hydrated(page);
  await pickQ1(page);
  await grid(page)
    .locator('[data-past-work-paste]')
    .fill(`Title\tDate\tCategory\tOwner\nMade-up own award ${tag}\t14/01/2025\tAwards\tSomebody Else`);
  await expect(summary(page)).toContainText('1 row ready · 0 refused');
  await expect(grid(page).locator('th[data-column="person"]'), 'no person column').toHaveCount(0);
  await grid(page).locator('[data-past-work-save]').click();
  await expect
    .poll(async () => await sql(`select owner_id from perf.achievement where title = $1`, [`Made-up own award ${tag}`]))
    .toEqual([{ owner_id: member.id }]);
});

test('on a phone an admin in no team opens the plan and picks one person; and in Arabic', async ({ page }) => {
  test.setTimeout(240_000);
  const admin = await personAs('admin');
  const worker = await personAs('member');
  const tag = admin.id.slice(0, 8);
  await sql(
    `with d as (insert into core.department (code, name_en, name_ar) values ($1, $2, 'إدارة مختلقة') returning id)
     update core.person set department_id = (select id from d) where id = any($3::uuid[])`,
    [`l95_${tag}`, `Made-up Dept ${tag}`, [admin.id, worker.id]],
  );
  await inATeam(worker);
  await page.setViewportSize(PHONE);
  await signIn(page, admin.email, '/kpis/achievements/past');
  await hydrated(page);
  await pickQ1(page);
  const none = page.locator('[data-no-categories="2025"]');
  await expect(none, "the report's year has no plan").toContainText(
    `No categories for Made-up Dept ${tag} in 2025 yet.`,
  );
  await look(page, 'past-achievements-no-plan-phone');
  await none.getByRole('button', { name: 'Open the 2025 plan' }).click();
  await expect(none, 'opening the plan clears the line').toHaveCount(0);
  await grid(page)
    .locator('[data-past-work-paste]')
    .fill(`Title\tDate\tCategory\nMade-up phone award ${tag}\t14/01/2025\tAwards`);
  await expect(summary(page), 'someone in no team names a person first').toContainText('0 rows ready · 1 refused');
  await page.locator('[data-past-owner]').getByRole('combobox').click();
  await page.getByRole('option', { name: worker.name, exact: true }).click();
  await expect(summary(page)).toContainText('1 row ready · 0 refused');
  await look(page, 'past-achievements-phone');

  await withArabicOn(admin.id, 'Landing 95 in Arabic', async () => {
    await readsArabic(admin.id);
    for (const [size, name] of [
      [PHONE, 'phone'],
      [DESK, 'desk'],
    ] as const) {
      await page.setViewportSize(size);
      await page.goto('/kpis/achievements');
      await hydrated(page);
      // on a phone it stands behind the ⋯ (V816)
      const past = page.locator(name === 'phone' ? '[data-menu-achievements-past]' : '[data-achievements-past]');
      await look(page, `achievements-list-${name}-ar`);
      if (name === 'phone') await page.locator('[data-achievements-more]').click();
      await expect(past).toHaveText('إضافة عمل سابق');
      await past.click();
      await expect(page).toHaveURL(/achievements\/past$/);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await grid(page).getByLabel('التقرير المصدر').click();
      await page.getByRole('option', { name: 'التجاري (ربع سنوي)' }).click();
      await grid(page).getByLabel('أي تقرير').click();
      await page.getByRole('option', { name: 'الربع 1 2025' }).click();
      await grid(page)
        .locator('[data-past-work-paste]')
        .fill(
          `العنوان\tالتاريخ\tالفئة\nجائزة مختلقة ${tag}\t١٤/٠١/٢٠٢٥\tالجوائز\nسطر مختلق ${tag}\t15/01/2025\tفئة مختلقة`,
        );
      await expect(grid(page).locator('[data-line="3"]')).toContainText('فئة غير معروفة');
      await look(page, `past-achievements-${name}-ar`);
    }
  });
});
