/**
 * Landing 100 in Arabic, wide and on a phone — it runs alone (Arabic is one setting for everyone).
 *   V820  a code's page counts the invoice that only carries the code beside the one with a recorded use, with no use
 *         to remove on it;
 *   V821  a total typed over lines that add up to something else is refused in its own box, in words.
 * Nothing scrolls sideways. Every value is made up. In English: landing-66-partner-records-and-codes.spec.ts and
 * landing-63-finance-entry-integrity.spec.ts.
 */
import { expect, test } from '@playwright/test';
import ar from '../../messages/ar.json' with { type: 'json' };
import { readsArabic, withArabicOn } from './support/arabic';
import { hydrated, signedInAdmin, tag, today } from './support/landing-32';
import { sideways } from './support/landing-34';

test('Arabic: a code counts the invoice that carries it, and a total that is not its lines is refused', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { call, admin } = await signedInAdmin(page);
  const text = `MADEUP${tag().toUpperCase()}`;
  const org = await call('partner_create', {
    p_partner: { trade_name_en: `Made Up Code Org ${tag()}`, sides: [{ side: 'client', type: 'corporate' }] },
  });
  const code = await call('identifier_add', {
    p_partner: org.id!,
    p_kind: 'discount_code',
    p_value: text,
    p_reason: 'made up',
  });
  const ref = `9998${Math.floor(Math.random() * 900000 + 100000)}`;
  for (const [number, total, carries] of [
    [`${ref}1`, 400, false],
    [`${ref}2`, 250, true],
  ] as const)
    await call('finance_row_add', {
      p_table: 'invoice',
      p_fields: {
        ref: number,
        kind: 'transaction',
        status: 'Fully Paid',
        created_on: today(),
        total_sar: total,
        customer_name: 'Made Up Code Org',
        ...(carries ? { discount_code: text } : {}),
      },
      p_reason: 'made up',
    });
  await call('code_use_add', {
    p_code: code.id!,
    p_invoice_ref: `${ref}1`,
    p_discount: 40,
    p_source: 'manual',
    p_reason: 'made up',
  });

  await withArabicOn(admin.id, 'made up: Landing 100 in Arabic', async () => {
    await readsArabic(admin.id);
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/codes?code=${code.id!}`);
      await hydrated(page);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.locator('[data-code-use]'), `both invoices are listed at ${width}`).toHaveCount(2);
      await expect(page.locator('[data-code-totals]'), `400 and 250 are collected at ${width}`).toContainText('650');
      const carried = page.locator('[data-code-use]').filter({ hasText: `${ref}2` });
      await expect(carried).toHaveAttribute('data-counted', 'true');
      const remove = ar.pages.codes.detail.remove;
      await expect(carried.getByRole('button', { name: remove }), 'no use to remove').toHaveCount(0);
      await expect(page.locator('[data-code-use]').getByRole('button', { name: remove })).toHaveCount(1);
      await page.screenshot({ path: `test-results/l100-code-ar-${width}.png`, fullPage: true });
      expect(await sideways(page), `the code's page keeps to the screen at ${width}`).toBeLessThanOrEqual(1);

      await page.goto('/finance/new');
      await hydrated(page);
      await page.locator('[data-add-line]').click();
      const boxes = page.locator('[data-line-row]').first().locator('input');
      await boxes.nth(0).fill('Made-up line');
      await boxes.nth(2).fill('700');
      const total = page.locator('[data-new-invoice] input[inputmode="decimal"]').first();
      await total.fill('500');
      await page.locator('[data-save]').click();
      const words = page.getByText(ar.finance.new.problem.notLines);
      await expect(words, `it says why at ${width}`).toBeVisible();
      await expect(total, 'on the total itself').toHaveAttribute('aria-invalid', 'true');
      await page.screenshot({ path: `test-results/l100-total-ar-${width}.png`, fullPage: true });
      expect(await sideways(page), `the form keeps to the screen at ${width}`).toBeLessThanOrEqual(1);
      await total.fill('700');
      await expect(words, 'right again once they agree').toHaveCount(0);
    }
  });
});
