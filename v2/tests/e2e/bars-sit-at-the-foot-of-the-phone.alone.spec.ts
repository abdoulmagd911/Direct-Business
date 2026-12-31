/**
 * On a phone a bar that stays in reach sits just above the bottom bar, never in the middle of the page (house rule 5's
 * walk, 31 Dec): the save bar of New invoice and Edit invoice, and the bar under the selected rows of a list. A field
 * reached with the keyboard is never left under the save bar. In English and Arabic; every value is made up.
 * It turns Arabic on, so it runs alone. Sabotages: tests/sabotage/bars-at-the-foot.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));

/** The room between a bar's foot and the foot of the page area, which is the top of the bottom bar. */
const roomUnder = (page: Page, bar: string) =>
  page.evaluate((b) => {
    const foot = document.querySelector('[data-page]')!.getBoundingClientRect().bottom;
    return Math.round(foot - document.querySelector(b)!.getBoundingClientRect().bottom);
  }, bar);

/** Tabs through the form from its status on: the names of the fields left under the save bar. */
async function fieldsUnderTheBar(page: Page): Promise<string[]> {
  await page.locator('[data-page]').evaluate((p) => p.scrollTo(0, 0));
  await page.locator('[data-new-invoice] [role="combobox"]').first().focus();
  const under: string[] = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const name = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const bar = document.querySelector('[data-new-invoice-actions]')!;
      if (!el.closest('[data-new-invoice]') || bar.contains(el)) return '';
      const over = el.getBoundingClientRect().bottom - bar.getBoundingClientRect().top;
      return over > 1 ? `${el.tagName} ${el.getAttribute('aria-label') ?? el.id} by ${Math.round(over)} px` : '';
    });
    if (name) under.push(name);
  }
  return under;
}

for (const lang of ['en', 'ar'] as const)
  test(`phone 375, ${lang}: the save bar and the bar under selected rows sit at the foot of the page`, async ({
    page,
  }) => {
    const admin = await makePerson({ admin: true });
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, admin.email);
    const tag = Math.random().toString(36).slice(2, 8);
    const made = await callAs(page.context(), 'finance_row_add', {
      p_table: 'invoice',
      p_fields: {
        ref: `TX-FOOT-${tag}`,
        kind: 'transaction',
        status: 'Draft',
        created_on: '2026-10-05',
        total_sar: 300,
      },
    });
    expect(made.status, 'the made-up invoice is saved').toBe(200);
    // a task needs its owner's team; twelve of them make the list longer than the screen
    await sql(
      `with made as (
         insert into core.team (department_id, code, name_en, name_ar)
         select id, $1, $2, 'فريق متخيل' from core.department where code = 'commercial' returning id)
       update core.person set team_id = (select id from made) where id = $3`,
      [`foot_${tag}`, `Made Up Foot Team ${tag}`, admin.id],
    );
    for (let i = 0; i < 12; i++) {
      const task = await callAs(page.context(), 'task_create', { p_values: { title: `Made-up foot ${tag} ${i}` } });
      expect(task.status, JSON.stringify(task.body)).toBe(200);
    }

    const walk = async () => {
      for (const [name, path] of [
        ['New invoice', '/finance/new'],
        ['Edit invoice', `/finance/invoice/${(made.body as { id: string }).id}`],
      ] as const) {
        await page.goto(path);
        await hydrated(page);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await expect(page.locator('[data-new-invoice-actions] [data-save]')).toBeVisible();
        const room = await roomUnder(page, '[data-new-invoice-actions]');
        expect(room, `${name}: the save bar sits at the foot of the page`).toBeGreaterThanOrEqual(8);
        expect(room, `${name}: the save bar sits at the foot of the page`).toBeLessThanOrEqual(16);
        expect(await fieldsUnderTheBar(page), `${name}: no field reached with Tab is under the bar`).toEqual([]);
        // at its end the page still shows every field and the bar, one under the other
        await page.locator('[data-page]').evaluate((p) => p.scrollTo(0, p.scrollHeight));
        await expect(page.locator('[data-new-invoice-actions] [data-save]')).toBeInViewport();
      }
      // Edit invoice again, and the database refuses (its answer is made up here): the refusal does not lie on the bar
      await page.route(/\/rpc\/finance_row_edit/, (r) =>
        r.fulfill({ status: 400, json: { code: 'P0001', message: 'common.invalid', details: 'made up', hint: null } }),
      );
      await page.getByLabel(lang === 'en' ? 'Name' : 'الاسم', { exact: true }).fill('Made up');
      await page.locator('[data-new-invoice-actions] [data-save]').click();
      const refusal = page.locator('[data-sonner-toast][data-type="error"]');
      await expect(refusal).toBeVisible();
      await page.waitForTimeout(400); // it slides into place
      const [bar, box] = [await page.locator('[data-new-invoice-actions]').boundingBox(), await refusal.boundingBox()];
      expect(box!.y + box!.height, 'the refusal leaves the save bar free').toBeLessThan(bar!.y);
      await page.goto(`/tasks?view=my_work&q=${tag}`);
      await hydrated(page);
      await page.locator('[data-task-row] [role="checkbox"]').first().click();
      await expect(page.locator('[data-bulk-bar]')).toBeVisible();
      const room = await roomUnder(page, '[data-bulk-bar]');
      expect(room, 'Tasks: the bar under selected rows sits at the foot of the page').toBeLessThanOrEqual(20);
      expect(room).toBeGreaterThanOrEqual(8);
    };
    if (lang === 'en') await walk();
    else
      await withArabicOn(admin.id, 'made up: the bars in Arabic', async () => {
        await readsArabic(admin.id);
        await walk();
      });
  });
