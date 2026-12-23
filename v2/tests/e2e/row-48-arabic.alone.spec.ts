/**
 * Row 48 — a client's own credit limit in Arabic, on a phone (V589): the field and its form read in Arabic and nothing
 * runs off the side. Arabic is a switch of the whole workspace, so this runs alone. Every value is made up.
 */
import { expect, test } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { doorOf, hydrated, personAs, seedOrg, signedInAs, today } from './support/landing-32';

test('the credit limit and its form read in Arabic on a phone', async ({ browser }) => {
  test.setTimeout(180_000);
  const head = await personAs('head');
  const me = await signedInAs(browser, head);
  const call = doorOf(me.context);
  const org = await seedOrg(call, 'Credit');
  await call('credit_limit_set', {
    p_partner: org.id,
    p_amount: 50_000,
    p_effective_from: today(),
    p_approved_by: head.id,
    p_reason: 'made up',
  });
  await withArabicOn(head.id, 'made up: row 48 in Arabic', async () => {
    await readsArabic(head.id);
    const phone = me.page;
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`/partners/${org.id}`);
    await hydrated(phone);
    const field = phone.locator('[data-own-credit-limit]:visible').first();
    await expect(field).toContainText('اعتمده');
    await expect(field).toContainText('50,000');
    await field.scrollIntoViewIfNeeded();
    if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/phone-ar.png` });
    await phone.locator('[data-credit-limit-change-own]:visible').first().click();
    await expect(phone.locator('[data-own-credit-limit-form]')).toContainText('الحد بالريال');
    if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/phone-ar-form.png` });
    const wide = await phone.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(wide, 'nothing runs off the side of the phone').toBeLessThanOrEqual(0);
  });
  await me.context.close();
});
