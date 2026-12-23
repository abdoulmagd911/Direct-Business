/**
 * Landing 80 (V674, V675) — Settings → Look (board 56) and the person's page in Arabic (board 54). It runs alone: the
 * look is one setting for everyone. An admin's colour nobody could read is refused with a plain reason, by the screen
 * and by the database; an accent is added, renamed, put in order and hidden by clicks, wide and on a phone; people
 * then find it, and a person who wore one that is hidden goes back to the starting one; with Mode only there is no
 * accent to pick. What was there is put back at the end. Every value is made up.
 * With L80_SHOTS set to a folder, each view is saved there as a picture. Sabotage: tests/sabotage/landing-80-e2e.mjs.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { makePerson, signIn, sql } from './support/stack';

const SHOTS = process.env.L80_SHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
const accentOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.accent);
const row = (page: Page, key: string) => page.locator(`[data-accent-row="${key}"]`);

test('an admin edits the accents by clicks; a colour nobody could read is refused; people get what is offered', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const admin = await makePerson({ admin: true });
  const member = await makePerson();
  await sql(
    `insert into core.person_profile (person_id, created_by, accent) values ($1, $1, 'blue')
       on conflict (person_id) do update set accent = excluded.accent`,
    [member.id],
  );
  const before = (
    await sql<{ id: string }>(`select id from core.setting where key = 'app.look' and deleted_at is null`)
  ).map((r) => r.id);
  try {
    await page.setViewportSize(DESKTOP);
    await signIn(page, admin.email, '/settings/look');
    await hydrated(page);
    await shot(page, 'settings-1440');
    await expect(
      row(page, 'orange').locator('[data-accent-remove]'),
      'what new people start with is locked',
    ).toBeDisabled();

    await page.locator('[data-accent-add]').click();
    const fresh = (await page.locator('[data-accent-row]').last().getAttribute('data-accent-row'))!;
    await row(page, fresh).locator('[data-accent-name-en]').fill('Sea');
    await row(page, fresh).locator('[data-accent-name-ar]').fill('بحري');
    await row(page, fresh).locator('[data-accent-colour]').fill('#FBAE16');
    await expect(row(page, fresh).locator('[data-accent-problem]')).toHaveText(
      'Too light: white words on a button in this colour are hard to read. Pick a darker one.',
    );
    await expect(page.locator('[data-look-save]'), 'and it cannot be saved').toBeDisabled();
    await shot(page, 'settings-1440-refused');
    await row(page, fresh).locator('[data-accent-colour]').fill('#0B7285');
    await row(page, fresh).getByRole('button', { name: 'Move up: Sea' }).click();
    await row(page, 'blue').getByRole('switch').click();
    await page.locator('[data-look-save]').click();
    await expect(page.getByText('Look saved')).toBeVisible();

    // the member wore Blue: it is hidden now, so they wear the starting accent, and find Sea
    const m = await signedInAs(browser, member, '/profile/look');
    await hydrated(m.page);
    expect(await accentOf(m.page), 'a hidden accent gives way to the starting one').toBe('orange');
    await expect(m.page.locator('[data-accent-pick="blue"]')).toHaveCount(0);
    await m.page.locator(`[data-accent-pick="${fresh}"]`).click();
    await m.page.locator('[data-look-apply]').click();
    await expect.poll(() => accentOf(m.page)).toBe(fresh);
    const primary = await m.page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--primary'),
    );
    expect(primary.trim().toLowerCase(), 'the new colour is on the page').toBe('#0b7285');

    // on a phone, by clicks too: Mode only
    await page.setViewportSize(PHONE);
    await page.goto('/settings/look');
    await hydrated(page);
    expect(await sideways(page), 'nothing scrolls sideways at 375 px').toBeLessThanOrEqual(0);
    const small = await page
      .locator('[data-look-editor] button, [data-look-editor] input')
      .evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.outerHTML.slice(0, 90)),
      );
    expect(small, 'every control is a 44 px target').toEqual([]);
    await shot(page, 'settings-375');
    await page.getByRole('combobox', { name: 'Each person may change' }).click();
    await page.getByRole('option', { name: 'Mode only' }).click();
    await page.locator('[data-look-save]').click();
    await expect(page.getByText('Look saved')).toBeVisible();
    await m.page.reload();
    await hydrated(m.page);
    await expect(m.page.locator('[data-look-card="mode"]')).toBeVisible();
    await expect(m.page.locator('[data-look-card="accent"]'), 'no accent to pick').toHaveCount(0);
    expect(await accentOf(m.page)).toBe('orange');
    await m.context.close();
  } finally {
    await sql(
      `update core.setting set deleted_at = now(), delete_reason = 'made-up test'
                where key = 'app.look' and deleted_at is null and not (id = any ($1::uuid[]))`,
      [before],
    );
    await sql(
      `update core.setting set deleted_at = null, deleted_by = null, delete_reason = null
                where id = any ($1::uuid[])`,
      [before],
    );
  }
});

test('Arabic: the Look page and its settings read right to left, wide and on a phone', async ({ browser }) => {
  test.setTimeout(240_000);
  const admin = await makePerson({ admin: true });
  await withArabicOn(admin.id, 'made up: the look in Arabic', async () => {
    await readsArabic(admin.id);
    const { context, page: ap } = await signedInAs(browser, admin, '/profile/look');
    for (const [name, size] of [
      ['1440', DESKTOP],
      ['375', PHONE],
    ] as const) {
      await ap.setViewportSize(size);
      await ap.goto('/profile/look');
      await hydrated(ap);
      await expect(ap.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(ap.locator('[data-accent-pick="teal"]'), 'an accent goes by its Arabic name').toHaveText(
        'أزرق مخضر',
      );
      expect(await sideways(ap), `Look, ${name} px`).toBeLessThanOrEqual(0);
      await shot(ap, `look-ar-${name}`);
      await ap.goto('/settings/look');
      await hydrated(ap);
      await expect(ap.locator('[data-accent-add]')).toHaveText('إضافة لون');
      expect(await sideways(ap), `Settings → Look, ${name} px`).toBeLessThanOrEqual(0);
      await shot(ap, `settings-ar-${name}`);
    }
    await context.close();
  });
});
