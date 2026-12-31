/**
 * V890 — on the real app: the Finance block says this month's dates until its person chooses another period under
 * Arrange, then this year's; the department figures the other way round; Undo is the arrangement's own. On a PC and on
 * a 375 px phone. Every value is made up. Sabotage: tests/sabotage/overview-periods.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { hydrated, personAs } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { signIn, sql } from './support/stack';
import { small } from './support/taps';

const block = (page: Page, kind: string) => page.locator(`[data-overview-block="${kind}"]`);

for (const [where, size] of [
  ['on a PC', { width: 1440, height: 900 }],
  ['on a phone', PHONE],
] as const) {
  test(`a block of figures shows the period chosen for it — ${where}`, async ({ page }) => {
    test.setTimeout(120_000);
    const admin = await personAs('admin');
    const [d] = await sql<{ y: string; m: string; t: string }>(
      `select to_char(date_trunc('year', core.riyadh_today()), 'FMDD Mon YYYY') as y,
              to_char(date_trunc('month', core.riyadh_today()), 'FMDD Mon YYYY') as m,
              to_char(core.riyadh_today(), 'FMDD Mon YYYY') as t`,
    );
    const dates = (from: string) => `${from} – ${d!.t}`;
    await page.setViewportSize(size);
    await signIn(page, admin.email, '/overview/arrange?view=team');
    await hydrated(page);
    await page.getByRole('switch', { name: 'Show Finance' }).click();
    await page.getByRole('switch', { name: 'Show Department figures' }).click();
    await page.getByRole('button', { name: 'Save' }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/overview\?view=team$/);
    await expect(block(page, 'finance').locator('header'), 'as before: this month').toContainText(dates(d!.m));
    await expect(block(page, 'figures').locator('header'), 'as before: this year').toContainText(dates(d!.y));

    await page.goto('/overview/arrange?view=team');
    await hydrated(page);
    await page.getByRole('button', { name: 'Edit Today' }).click();
    await expect(page.getByLabel('Rows')).toBeVisible();
    await expect(page.getByLabel('Period'), 'a list has rows, no period').toHaveCount(0);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    for (const [name, period] of [
      ['Finance', 'Year to date'],
      ['Department figures', 'Month to date'],
    ] as const) {
      await page.getByRole('button', { name: `Edit ${name}` }).click();
      await page.getByLabel('Period').click();
      await page.getByRole('option', { name: period }).click();
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      if (where === 'on a phone') expect(await small(page)).toEqual([]);
      await page.getByRole('button', { name: 'Apply' }).click();
    }
    await page.getByRole('button', { name: 'Save' }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/overview\?view=team$/);
    await expect(block(page, 'finance').locator('header')).toContainText(dates(d!.y));
    await expect(block(page, 'figures').locator('header')).toContainText(dates(d!.m));
    await page.reload();
    await expect(block(page, 'finance').locator('header'), 'and it stays').toContainText(dates(d!.y));
  });
}
