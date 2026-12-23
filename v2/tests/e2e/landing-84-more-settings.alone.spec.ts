/**
 * Landing 84 (V740 to V749) — more fixed values are changed by an admin by clicks, and the other screens follow. It runs
 * alone: each is one value for everyone. What was there is put back at the end. Every value is made up.
 *  1. Wide: Today's Three holds two and four days ahead is urgent; another person's My day says so.
 *  2. Wide: a kind of commission is added, renamed and hidden, and a new activity type says it counts as a call; the age
 *     bands of Finance take the days set.
 *  3. On a phone: the quick times are time boxes; times that disagree are refused in words; the capture box follows.
 *  4. In Arabic, on a phone: every one of them reads in Arabic, its box too, and nothing runs sideways.
 * The rules themselves: MORE-01 to MORE-08. With L84_SHOTS set to a folder, each view is saved there.
 * Sabotage: tests/sabotage/landing-84-e2e.mjs.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { openCapture } from './support/capture';
import { doorOf, hydrated, rowNo, seedOrg, signedInAdmin, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, seedTask, sideways, staffAs } from './support/landing-34';
import { makePerson, signIn, sql } from './support/stack';

test.skip(process.env.SIGN_IN_METHOD === 'code', 'the code door is on instead');

const GROUPS = {
  work: [
    'work.todays_three_each',
    'work.streak_tasks_a_day',
    'work.urgent_within_days',
    'work.today_ahead_days',
    'work.achievement_nudge',
    'work.quick_times',
  ],
  app: ['notify.snooze'],
  performance: ['perf.appraisal_year_start', 'perf.repeat_rule', 'perf.years_back', 'overview.first_year'],
  finance: ['finance.ageing_days', 'finance.payments_stale_days'],
} as const;
const KEYS = Object.values(GROUPS).flat() as string[];
const SHOTS = process.env.L84_SHOTS;
async function shot(page: Page, name: string, fullPage = false) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
}
const card = (page: Page, key: string) => page.locator(`[data-setting="${key}"]`);
const value = (page: Page, key: string) => card(page, key).locator('[data-setting-value]');
const dialog = (page: Page) => page.getByRole('dialog');
const save = (page: Page) => dialog(page).locator('[data-setting-save]');

/** Changes one setting by clicks: the box, a reason, Save. */
async function change(page: Page, key: string, fill: () => Promise<void>, shotName?: string) {
  await card(page, key).locator('[data-setting-change]').click();
  await fill();
  await dialog(page).getByLabel('Reason').fill('made up: a change of the numbers');
  if (shotName) await shot(page, shotName);
  await save(page).click();
  await expect(dialog(page)).toHaveCount(0);
}

/** The settings that stood before the case, put back whatever happens in it. */
async function putBack(run: () => Promise<void>) {
  const before = (
    await sql<{ id: string }>(`select id from core.setting where key = any ($1) and deleted_at is null`, [KEYS])
  ).map((r) => r.id);
  try {
    await run();
  } finally {
    await sql(
      `update core.setting set deleted_at = now() where key = any ($1) and deleted_at is null and not (id = any ($2::uuid[]))`,
      [KEYS, before],
    );
    await sql(`update core.setting set deleted_at = null where id = any ($1::uuid[]) and deleted_at is not null`, [
      before,
    ]);
  }
}

test('wide: how many Today’s Three holds and when a task is urgent are changed by clicks; My day follows', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  const member = await staffAs('member');
  for (let n = 1; n <= 4; n++) await seedTask(member, `Made-up starred ${n}`, { offset: 6, starred: true });
  await putBack(async () => {
    await page.setViewportSize(DESKTOP);
    await signIn(page, admin.email, '/settings/work');
    await hydrated(page);
    await expect(value(page, 'work.todays_three_each'), 'it starts as it was').toHaveText('3');
    await expect(value(page, 'work.urgent_within_days')).toHaveText('2');
    await change(page, 'work.todays_three_each', async () => {
      await dialog(page).getByLabel('New value').fill('0');
      await dialog(page).getByLabel('Reason').fill('made up');
      await expect(save(page), 'a group of none is not saved').toBeDisabled();
      await dialog(page).getByLabel('New value').fill('2');
      await expect(dialog(page).getByText('Department', { exact: true }), 'one value for everyone').toHaveCount(0);
    });
    await expect(value(page, 'work.todays_three_each')).toHaveText('2');
    await change(page, 'work.urgent_within_days', () => dialog(page).getByLabel('New value').fill('4'));
    await shot(page, 'work-1440', true);

    const m = await signedInAs(browser, member, '/my-day');
    await hydrated(m.page);
    await expect(m.page.locator('[data-three-group="important"] [data-three-count]'), 'two are drawn').toHaveText('2');
    await expect(m.page.locator('[data-three-source="short"]'), 'and the words say four days').toContainText('4');
    await shot(m.page, 'my-day-1440');
    await m.page.context().close();
  });
});

test('wide: the lists and the age bands are changed by clicks; Finance follows', async ({ page }) => {
  test.setTimeout(240_000);
  const t = Date.now().toString(36);
  const kind = `test_kind_${t}`;
  const type = `test_type_${t}`;
  const add = async (list: string, key: string, name: string, more?: () => Promise<void>) => {
    await page.locator(`[data-list="${list}"] [data-list-add]`).click();
    await dialog(page).getByText('Details', { exact: true }).click();
    await dialog(page).getByLabel('Key').fill(key);
    await dialog(page).getByLabel('Name', { exact: true }).fill(name);
    await dialog(page).getByLabel('Name (Arabic)').fill('اسم تجريبي');
    await more?.();
    await dialog(page).locator('[data-list-save]').click();
    await expect(dialog(page)).toHaveCount(0);
  };
  try {
    await putBack(async () => {
      await page.setViewportSize(DESKTOP);
      // an admin, on a Finance that has had its first import
      await signedInAdmin(page);
      await page.goto('/settings/finance');
      await hydrated(page);
      const kinds = page.locator('[data-list="commission_kind"]');
      await expect(kinds.locator('[data-list-entry]').first(), 'the kinds it starts with').toBeVisible();
      await add('commission_kind', kind, 'Made-up commission');
      const row = kinds.locator(`[data-list-entry="${kind}"]`);
      await expect(row).toContainText('Made-up commission');
      await row.getByRole('button', { name: /Edit/ }).click();
      await dialog(page).getByLabel('Name', { exact: true }).fill('Made-up, renamed');
      await dialog(page).locator('[data-list-save]').click();
      await expect(row).toContainText('Made-up, renamed');
      await kinds.scrollIntoViewIfNeeded();
      await shot(page, 'finance-1440', true);
      await row.locator('[data-list-archive]').click();
      await dialog(page).locator('[data-list-archive-confirm]').click();
      await expect(row, 'hidden').toHaveCount(0);

      await expect(value(page, 'finance.ageing_days')).toContainText('30');
      await change(
        page,
        'finance.ageing_days',
        async () => {
          await dialog(page).getByLabel('First band ends, in days (1 to 365)').fill('10');
          await dialog(page).getByLabel('Second band ends, in days (2 to 730)').fill('20');
          await dialog(page).getByLabel('Third band ends, in days (3 to 1095)').fill('45');
        },
        'bands-1440',
      );
      const org = await seedOrg(doorOf(page.context()), 'Owing');
      const pending = rowNo();
      await doorOf(page.context())('finance_row_add', {
        p_table: 'invoice',
        p_fields: {
          ref: pending,
          kind: 'transaction',
          status: 'Pending',
          created_on: new Date(Date.now() - 15 * 86_400_000).toISOString().slice(0, 10),
          total_sar: 1000,
          client_id: org.cid,
        },
        p_reason: 'made up e2e',
      });
      await page.goto('/finance?tab=owed');
      await expect(page.locator('[data-ageing-total="days_31_60"]'), 'the second band by its days').toContainText(
        /11\D+20/,
      );
      await expect(
        page.locator(`[data-ageing-row][data-number="${pending}"]`),
        'fifteen days old: the second band now',
      ).toHaveAttribute('data-ageing-row', 'days_31_60');
      await page.locator('[data-ageing-scope]').scrollIntoViewIfNeeded();
      await shot(page, 'ageing-1440');

      await page.goto('/settings/partners');
      await hydrated(page);
      await add('activity_type', type, 'Made-up call', async () => {
        await dialog(page).getByLabel('Counts as').click();
        await page.getByRole('option', { name: 'A call', exact: true }).click();
        await shot(page, 'type-1440');
      });
      const added = page.locator(`[data-list="activity_type"] [data-list-entry="${type}"]`);
      await expect(added.locator('[data-list-extra="call"]'), 'it says what it counts as').toBeVisible();
      await shot(page, 'partners-1440', true);
    });
  } finally {
    await sql(`update finance.commission_kind set deleted_at = now() where key = $1 and deleted_at is null`, [kind]);
    await sql(`update partner.activity_type set deleted_at = now() where key = $1 and deleted_at is null`, [type]);
  }
});

test('on a phone: the quick times are set in time boxes, and the capture box offers them', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  const member = await makePerson();
  await putBack(async () => {
    await page.setViewportSize(PHONE);
    await signIn(page, admin.email, '/settings/work');
    await hydrated(page);
    const key = 'work.quick_times';
    await card(page, key).locator('[data-setting-change]').click();
    const times = dialog(page).locator('[data-setting-times] li');
    await expect(times).toHaveCount(5);
    await times.first().getByRole('button').click();
    await expect(times).toHaveCount(4);
    await dialog(page).locator('[data-setting-time-add]').click();
    await times.last().getByRole('textbox').fill('16:15');
    // a morning after the end of the day is refused, in words
    await dialog(page).getByLabel('Morning').fill('19:00');
    await dialog(page).getByLabel('Reason').fill('made up: other hours');
    expect(await sideways(page), 'nothing runs sideways').toBeLessThanOrEqual(0);
    await shot(page, 'times-375');
    await save(page).click();
    await expect(page.getByText(/before the end of the day/i).first(), 'refused in words').toBeVisible();
    await dialog(page).getByLabel('Morning').fill('10:00');
    await save(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(value(page, key)).toContainText('16:15');

    const m = await signedInAs(browser, member, '/my-day');
    await m.page.setViewportSize(PHONE);
    await hydrated(m.page);
    await openCapture(m.page);
    await m.page.locator('[data-quick-kind="reminder"]').click();
    await m.page.locator('[data-when-chip="pick"]').click();
    const box = m.page.getByRole('dialog');
    await expect(box.getByRole('radio', { name: '16:15' }), 'the new time is offered').toBeVisible();
    await expect(box.getByRole('radio', { name: '08:00' }), 'the old one is not').toHaveCount(0);
    await shot(m.page, 'capture-375');
    await m.page.context().close();
  });
});

test('in Arabic, on a phone: every one of them reads in Arabic, and nothing runs sideways', async ({ page }) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  await readsArabic(admin.id);
  await withArabicOn(admin.id, 'landing-84 e2e', async () => {
    await page.setViewportSize(PHONE);
    await signIn(page, admin.email, '/settings/work');
    for (const [group, keys] of Object.entries(GROUPS)) {
      await page.goto(`/settings/${group}`);
      await hydrated(page);
      for (const key of keys) {
        expect(await card(page, key).innerText(), `${key}: no English word on its card`).not.toMatch(/[A-Za-z]{3,}/);
        await card(page, key).locator('[data-setting-change]').click();
        await expect(dialog(page)).toBeVisible();
        expect(await dialog(page).innerText(), `${key}: nor in its box`).not.toMatch(/[A-Za-z]{3,}/);
        expect(await sideways(page), `${key}: nothing runs sideways`).toBeLessThanOrEqual(0);
        await shot(page, `${key}-375-ar`);
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toHaveCount(0);
      }
      expect(await sideways(page), `${group}: nothing runs sideways`).toBeLessThanOrEqual(0);
      await shot(page, `${group}-375-ar`, true);
    }
  });
});
