/**
 * Landing 81 (V720 to V724) in the browser: a number on a tab, a chip, a heading or the bell is the rows a person finds
 * when they open it — as an admin, a manager and a member, with and without a filter.
 *  1. Tasks: the tab, the count line and the Show done button against the rows drawn, and under a search.
 *  2. The bell: three comments on one record and one task given are two items: badge, day head and list agree.
 *  3. Clients: the header, the side tab, the four cards and (at 375 px) the chips against the rows of the list.
 *  4. Achievements: the header against the rows.
 *  5. Finance: the Ledger's line against its two lists, for whoever opens Finance.
 *  6. Quick add puts a task on an internal project, on a phone.
 * Every value is made up. Sabotage: tests/sabotage/landing-81-e2e.mjs.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { openFinanceTab, blocksSettled } from './support/finance-blocks';
import { num, ownMonth, rowNo, seedImported, seedOrg, signedInAdmin } from './support/landing-32';
import { DESKTOP, PHONE, doorOf, hydrated, seedTask, sideways, signedInAs, staffAs, tag } from './support/landing-34';
import { ensureAchievementPlan } from './support/achievement-plan';
import { project } from './support/projects';
import { callAs, sql } from './support/stack';

const ROLES = ['admin', 'manager', 'member'] as const;
const go = async (page: Page, to: string) => {
  await page.goto(to);
  await hydrated(page);
};
const digits = (s: string) => Number(s.replace(/\D/g, ''));
/** The number at the end of a tab or chip, or null when it carries none. */
const numberIn = async (page: Page, selector: string) => {
  const text = await page.locator(selector).innerText();
  return /\d/.test(text) ? digits(text) : null;
};

for (const role of ROLES) {
  test(`${role} · Tasks: the tab, the count line and Show done are the rows drawn, filtered or not`, async ({
    browser,
  }) => {
    const me = await staffAs(role);
    const word = tag();
    const numbers: string[] = [];
    for (const [i, day] of [0, -2, 5].entries())
      numbers.push(await seedTask(me, `Made-up ${i ? 'other' : word} open ${i}`, { offset: day }));
    const [now] = await sql<{ d: string }>(`select core.riyadh_today()::text as d`);
    for (const i of [1, 2]) numbers.push(await seedTask(me, `Made-up done ${i}`, { offset: 0, doneOn: now!.d }));
    const dropped = await seedTask(me, 'Made-up dropped', { offset: 0, doneOn: now!.d });
    await sql(
      `update work.task set status_id = (select id from work.task_status where meaning = 'cancelled' and deleted_at is null limit 1)
        where number = $1`,
      [dropped],
    );
    const { context, page } = await signedInAs(browser, me);
    const rows = page.locator('[data-task-row]');
    const line = page.locator('[data-task-count-line]');
    const openTab = 'nav a[aria-current="page"]:has-text("My work")';

    await go(page, '/tasks?view=my_work');
    await expect(rows).toHaveCount(3);
    await expect(line).toHaveText('My work · 3 open tasks · 1 due today · 1 overdue · 2 done · 1 cancelled');
    expect(await numberIn(page, openTab), 'the tab is the open rows').toBe(3);
    const show = page.locator('[data-task-show-done]');
    await expect(show).toHaveText('Show done and cancelled (3)');
    await show.click();
    await expect(rows, 'the three open ones and the three it named').toHaveCount(6);

    await go(page, `/tasks?view=my_work&q=${word}`);
    await expect(rows).toHaveCount(1);
    await expect(line).toHaveText(/^My work, filtered · 1 open task ·/);
    expect(
      await numberIn(page, openTab),
      'a tab opens the whole view, so a filtered list gives it no number',
    ).toBeNull();
    await context.close();
  });

  test(`${role} · Clients, Suppliers and Achievements: every number is the rows of its list`, async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const { call } = await signedInAdmin(page);
    const word = `Count ${tag()}`;
    for (let i = 0; i < 3; i += 1) await seedOrg(call, word);
    const me = await staffAs(role);
    const { context, page: mine } = await signedInAs(browser, me);
    for (const base of ['/clients', '/suppliers']) {
      const q = base === '/clients' ? word : 'made-up-nothing-has-this-name';
      await go(mine, `${base}?q=${encodeURIComponent(q)}`);
      const drawn = base === '/clients' ? 3 : 0;
      await expect(mine.locator('[data-partner-link]')).toHaveCount(drawn);
      expect(num(await mine.locator('[data-partners-total]').innerText()), `${base}: the header`).toBe(drawn);
      await expect(mine.locator('[data-side-count]'), 'no side number under a search').toHaveCount(0);
    }
    // each card's number is the rows it leaves, and pressing one does not move the others
    await go(mine, `/clients?q=${encodeURIComponent(word)}`);
    await expect(mine.locator('[data-partner-link]')).toHaveCount(3);
    const cards: { key: string; href: string; count: number }[] = [];
    for (const card of await mine.locator('[data-kpi]:not([data-kpi-unknown])').all())
      cards.push({
        key: (await card.getAttribute('data-kpi'))!,
        href: (await card.getAttribute('href')) ?? '',
        count: Number(/^\d+$/m.exec(await card.innerText())![0]),
      });
    expect(cards.length, 'the cards with a number').toBeGreaterThanOrEqual(3);
    for (const card of cards) {
      await go(mine, card.href);
      await expect(mine.locator('[data-partner-link]'), `the ${card.key} card`).toHaveCount(card.count);
    }
    // the whole side: the header and the side tab are one number
    await go(mine, '/clients');
    const whole = num(await mine.locator('[data-partners-total]').innerText());
    const side = mine.locator('[data-side-tab="client"] [data-side-count]');
    if (await side.count()) expect(num(await side.innerText())).toBe(whole);
    // the phone's chips are the same filters under the cards' own names
    await mine.setViewportSize(PHONE);
    await go(mine, `/clients?q=${encodeURIComponent(word)}`);
    const chip = mine.locator('[data-kpi-chip="attention"]');
    await expect(chip).toHaveText(/^Stale\s*\d+$/);
    const stale = digits(await chip.innerText());
    await chip.click();
    await expect(mine).toHaveURL(/stale=1/);
    await expect(mine.locator('[data-partner-link]')).toHaveCount(stale);
    expect(await sideways(mine)).toBeLessThanOrEqual(0);
    await mine.setViewportSize(DESKTOP);

    // achievements of one's own
    await ensureAchievementPlan();
    const [cat] = await sql<{ code: string }>(
      `select c.code from perf.achievement_category c where c.active and c.deleted_at is null
         and c.required_ref_system_id is null and not c.has_deal_value and not c.sets_prospect order by c.code limit 1`,
    );
    for (const n of [1, 2]) {
      const made = await callAs(context, 'achievement_log', {
        p_values: {
          category: cat!.code,
          title: `Made-up result ${n}`,
          happened_on: new Date().toISOString().slice(0, 10),
        },
      });
      expect(made.status, JSON.stringify(made.body)).toBe(200);
    }
    await go(mine, '/kpis/achievements?mine=1');
    await expect(mine.locator('[data-achievement-row]')).toHaveCount(2);
    expect(num(await mine.locator('[data-achievements-total]').innerText())).toBe(2);
    await context.close();
  });

  test(`${role} · the bell counts the items it lists`, async ({ page, browser }) => {
    const { call } = await signedInAdmin(page);
    const me = await staffAs(role);
    const task = await call<{ id: string }>('task_create', {
      p_values: { title: `Made-up shared ${tag()}`, owner_id: me.id },
    });
    for (const n of [1, 2, 3])
      await call('comment_add', { p_entity: 'task', p_id: task.id, p_body: `Made-up remark ${n}` });
    const { context, page: mine } = await signedInAs(browser, me);
    const bell = mine.locator('[data-bell]');
    await expect(bell).toHaveAttribute('data-unread', '2');
    await bell.click();
    const panel = mine.locator('[data-notifications-panel]');
    await expect(panel.locator('[data-notification][data-unread]')).toHaveCount(2);
    await expect(panel.locator('[data-notifications-group="today"] [data-notifications-group-unread]')).toHaveText(
      '2 unread',
    );
    expect(
      (await panel.getByRole('tab').allInnerTexts()).map((x) => x.replace(/\D/g, '')),
      'All 2, Mentions none, Assigned 1',
    ).toEqual(['2', '', '1']);
    await context.close();
  });
}

test('Finance: the Ledger says as many rows as it lists, counted and not yet counted, for whoever opens it', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const { call, admin } = await signedInAdmin(page);
  const month = await ownMonth('1958-05');
  const org = await seedOrg(call, 'Counted');
  await seedImported(org.id, admin.id, month.mid, [
    { number: rowNo(), revenue: 700, cost: 200 },
    { number: rowNo(), revenue: 300, cost: 100 },
  ]);
  const batch = randomUUID();
  await sql(
    `insert into work.import_batch (id, partner_id, signature, file_name, created_by)
     values ($1, $2, 'invoice_export', 'made-up-l81.csv', $3)`,
    [batch, org.id, admin.id],
  );
  for (let i = 0; i < 3; i += 1)
    await sql(
      `insert into work.import_record (partner_id, batch_id, kind, transaction_ref, record_date, amount_sar, revenue_sar,
                                       fully_paid, status_text, created_by)
       values ($1, $2, 'transaction', $3, $4, 100, 100, false, 'Waiting for Issuing', $5)`,
      [org.id, batch, rowNo(), month.mid, admin.id],
    );
  const levels = await sql<{ key: string; level: string }>(
    `select r.key, l.level::text as level from core.role r join core.role_page_level l on l.role_id = r.id
      where l.page_key = 'finance' and l.deleted_at is null and r.key in ('manager', 'member')`,
  );
  for (const role of ROLES) {
    if (role !== 'admin' && !levels.some((l) => l.key === role && l.level !== 'none')) continue;
    const { context, page: mine } = await signedInAs(browser, await staffAs(role));
    await go(mine, month.url);
    await blocksSettled(mine);
    await openFinanceTab(mine, 'Ledger');
    const line = mine.locator('[data-finance-ledger-counts]');
    await expect(line, role).toContainText('Counted rows: 2');
    await expect(mine.locator('[data-finance-ledger-row]'), role).toHaveCount(2);
    await expect(mine.locator('[data-ledger-waiting-count]'), role).toHaveText('Not yet counted (3)');
    await expect(mine.locator('[data-ledger-not-yet-counted-row]'), role).toHaveCount(3);
    await context.close();
  }
});

test('Quick add on a phone puts a task on an internal project', async ({ page }) => {
  const { admin } = await signedInAdmin(page);
  // the person's own team: a task needs one
  const other = await staffAs('member');
  await sql(`update core.person set team_id = $2 where id = $1`, [admin.id, other.teamId]);
  const name = `Made-up move ${tag()}`;
  const made = await project(page.context(), { name });
  await page.setViewportSize(PHONE);
  await go(page, '/tasks?new=1');
  const form = page.locator('[data-quick-add]');
  await expect(form).toBeVisible();
  const title = `Made-up errand ${tag()}`;
  await form.getByLabel('Title').fill(title);
  await form.getByLabel('Project').click();
  await page.getByRole('option', { name: `${made.number} · ${name}`, exact: true }).click();
  await form.locator('[data-quick-add-save]').click();
  await expect
    .poll(() =>
      sql<{ work_type: string; project: string }>(
        `select t.work_type::text as work_type, p.name as project from work.task t
           join work.project p on p.id = t.project_id where t.title = $1`,
        [title],
      ),
    )
    .toEqual([{ work_type: 'internal', project: name }]);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  // the project's own page counts it
  await expect
    .poll(async () => {
      const r = await doorOf(page.context())<{ rows: { id: string; tasks_total?: number }[] }>('projects_screen', {});
      return JSON.stringify(r).includes(name);
    })
    .toBe(true);
});
