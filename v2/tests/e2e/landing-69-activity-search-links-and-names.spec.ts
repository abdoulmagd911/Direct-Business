/**
 * Landing 69 — the Activity page on the real stack (the review of 2 Dec):
 *   F-18  the log is searched: the typed words go into the address and only what says them is listed; words nothing
 *         says leave "Nothing in the log matches" with the way back;
 *   F-21  a contact's line opens the organisation it lives on;
 *   F-22  a tier set on a side reads by the tier's name, never "— → —".
 * The database decides (HIST-04). Every value is made up.
 * Sabotages: tests/sabotage/landing-69-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { sql } from './support/stack';
import { doorOf, hydrated, personAs, signedInAs, tag } from './support/landing-32';

/** A made-up tier on the Partner side, there for every run (a list entry is settings data, never real). */
async function madeUpTier() {
  await sql(
    `insert into partner.side_tier (side, key, name_en, name_ar, sort, active)
     select 'client', 'madeup_tier_69', 'Made Up Tier 69', 'فئة تجريبية 69', 969, true
     where not exists (select 1 from partner.side_tier where side = 'client' and key = 'madeup_tier_69')`,
  );
}

test('the change log is searched, a contact’s line opens its organisation, and a tier is named', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await madeUpTier();
  const head = await personAs('head');
  const me = await signedInAs(browser, head, '/my-day');
  await hydrated(me.page);
  const call = doorOf(me.context);
  const word = `Logsearch${tag()}`;
  const made = await call('partner_create', {
    p_partner: { trade_name_en: `Made Up ${word} Org`, sides: [{ side: 'client', type: 'corporate' }] },
  });
  const id = made.id!;
  // each of these carries the made-up word, so the search finds all three lines
  await call('contact_save', { p_partner: id, p_id: null, p_values: { name_en: `Made Up ${word} Contact` } });
  await call('partner_side_set', {
    p_id: id,
    p_side: 'client',
    p_values: { tier: 'madeup_tier_69' },
    p_reason: `made up: ${word} tier`,
  });

  await me.page.goto('/activity');
  await hydrated(me.page);
  const box = me.page.locator('[data-activity-search]');
  await expect(box, 'the Activity page has a search box').toBeVisible();

  // F-18: the search
  await box.fill(word);
  await box.press('Enter');
  await expect(me.page, 'the typed words are in the address').toHaveURL(new RegExp(`[?&]q=${word}`));
  await hydrated(me.page);
  const rows = me.page.locator('[data-activity-changes] [data-history-row]');
  await expect(rows, 'only the three made-up changes are listed').toHaveCount(3);
  await expect(me.page.locator('[data-activity-changes]')).toContainText(`Made Up ${word} Org`);

  // F-21: the contact's line opens the organisation it lives on
  const contact = rows.filter({ hasText: 'Contact added' });
  await expect(contact.locator('a').first(), 'a contact’s line opens its organisation').toHaveAttribute(
    'href',
    `/partners/${id}`,
  );

  // F-22: the tier is named
  const tier = rows.locator('[data-history-field="tier_id"]');
  await expect(tier, 'the tier is named').toContainText('Made Up Tier 69');

  // F-18: words nothing says
  await box.fill(`nothing says ${word}zzz`);
  await box.press('Enter');
  await expect(me.page.getByText('Nothing in the log matches'), 'a search with no match says so').toBeVisible();
  await me.page.locator('[data-activity-clear]').click();
  await expect(me.page, 'Clear filters takes the search off the address').not.toHaveURL(/[?&]q=/);
  await expect(me.page.locator('[data-activity-changes] [data-history-row]').first()).toBeVisible();

  // nothing scrolls sideways on a phone, with the search on
  await me.page.setViewportSize({ width: 375, height: 800 });
  await me.page.goto(`/activity?q=${word}`);
  await hydrated(me.page);
  await expect(me.page.locator('[data-activity-search]')).toHaveValue(word);
  const wider = await me.page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wider, 'the Activity page does not scroll sideways at 375 px').toBeLessThanOrEqual(1);
  await me.context.close();
});
