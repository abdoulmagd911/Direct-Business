/**
 * Landing 76 in Arabic, on a PC and on a phone: the Pipeline reads right to left — the first stage at the right, the
 * funnel's words, the names an admin wrote in Arabic, Latin digits — and nothing scrolls sideways. It runs alone (Arabic
 * is one setting for everyone, support/arabic.ts). Every value is made up.
 * Sabotage: tests/sabotage/landing-76-e2e.mjs "l76-the-board-keeps-its-english-name-in-arabic".
 */
import { expect, test } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { boardFor, cardsOn, hydrated, partner, teamFor } from './support/pipeline';
import { makePerson, signIn } from './support/stack';

test('Arabic: the Pipeline reads right to left, on a PC and on a phone', async ({ page }) => {
  test.setTimeout(150_000);
  const me = await makePerson({ admin: true });
  await teamFor(me);
  const tag = me.id.slice(0, 8);
  await readsArabic(me.id);
  await withArabicOn(me.id, 'made up: Landing 76 in Arabic', async () => {
    await page.setViewportSize(DESKTOP);
    await signIn(page, me.email, '/my-day');
    await hydrated(page);
    const org = await partner(page.context(), `Made-up Partner ${tag}`, `شريك تجريبي ${tag}`);
    const board = await boardFor(page.context(), tag, `Made-up deals ${tag}`, `صفقات تجريبية ${tag}`);
    await cardsOn(page.context(), board, [
      { title: 'بطاقة أولى', value: 610_000, partner: org },
      { title: 'بطاقة ثانية', stage: 'won', value: 90_000, partner: org },
    ]);
    await page.goto(`/pipeline?board=${board}`);
    await hydrated(page);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('h1')).toHaveText(`صفقات تجريبية ${tag}`);
    await expect(page.locator('[data-board-total]')).toHaveText('بطاقتان · 700,000 ريال');
    await expect(page.locator('[data-funnel] h2')).toHaveText('القمع');
    await expect(page.locator('[data-add]')).toHaveText('إضافة بطاقة');
    await expect(page.locator('[data-edit-stages]')).toHaveText('تعديل المراحل');
    await expect(page.locator('[data-card]').first()).toContainText(`شريك تجريبي ${tag}`);
    const xs = await page
      .locator('[data-board-column]')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
    expect(xs[0]!, 'the first stage is at the right').toBeGreaterThan(xs[1]!);
    await page.locator('[data-edit-stages]').click();
    const edit = page.locator('[data-side-sheet="board"]');
    await expect(edit.locator('[data-names-in="ar"]'), 'names open in the language on screen').toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect((await edit.boundingBox())!.x, 'the form comes in from the end edge, the left').toBeLessThanOrEqual(1);
    await edit.getByRole('button', { name: 'إلغاء' }).click();
    await page.setViewportSize(PHONE);
    await expect(page.locator('[data-board-column]:visible')).toHaveCount(1);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/ar-phone.png` });
    await page.setViewportSize(DESKTOP);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/ar.png` });
  });
});
